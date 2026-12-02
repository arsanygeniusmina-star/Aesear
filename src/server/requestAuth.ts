import { createHash } from 'node:crypto';
import firebaseConfig from '../../firebase-applet-config.json';

interface FirebaseLookupResponse {
  users?: Array<{
    localId?: string;
    disabled?: boolean;
  }>;
}

const authenticatedTokens = new Map<string, { uid: string; expiresAt: number }>();

/**
 * Verifies a Firebase ID token with Firebase Authentication's accounts:lookup
 * endpoint. Both permanent accounts and anonymous guest sessions are accepted;
 * authorization is scoped to the Firebase UID and Firestore owner rules.
 */
export async function verifyFirebaseIdToken(
  authorization: string | string[] | undefined,
): Promise<string | null> {
  const header = Array.isArray(authorization) ? authorization[0] : authorization;
  const match = typeof header === 'string'
    ? header.match(/^Bearer\s+([^\s]+)$/i)
    : null;
  const token = match?.[1];
  if (!token || token.length > 4096) return null;

  const cacheKey = createHash('sha256').update(token).digest('hex');
  const cached = authenticatedTokens.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.uid;
  if (cached) authenticatedTokens.delete(cacheKey);
  const apiKey = process.env.FIREBASE_API_KEY || firebaseConfig.apiKey;
  if (!apiKey) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(
      'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(apiKey),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: token }),
        signal: controller.signal,
      },
    );
    if (!response.ok) return null;

    const data = await response.json() as FirebaseLookupResponse;
    const user = data.users?.[0];
    if (!user?.localId || user.disabled === true) {
      return null;
    }

    // Cache successful verification briefly to avoid a lookup on every TTS/STT turn.
    authenticatedTokens.set(cacheKey, { uid: user.localId, expiresAt: Date.now() + 45_000 });
    if (authenticatedTokens.size > 1500) {
      const now = Date.now();
      for (const [key, value] of authenticatedTokens) {
        if (value.expiresAt <= now) authenticatedTokens.delete(key);      }
      while (authenticatedTokens.size > 1200) {
        const oldest = authenticatedTokens.keys().next().value;
        if (!oldest) break;
        authenticatedTokens.delete(oldest);
      }
    }
    return user.localId;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}


const requestWindows = new Map<string, number[]>();

/** Best-effort per-instance sliding-window limiter; use a shared store for a
 * strict global limit across independent serverless instances. */
export function consumeUserRateLimit(
  uid: string,
  scope: string,
  maxRequests: number,
  windowMs = 60_000,
): { allowed: boolean; retryAfterMs: number } {
  const now = Date.now();
  const key = scope + ':' + uid;
  const recent = (requestWindows.get(key) || []).filter((stamp) => now - stamp < windowMs);
  if (recent.length >= maxRequests) {
    requestWindows.set(key, recent);
    return { allowed: false, retryAfterMs: Math.max(1, windowMs - (now - recent[0])) };
  }
  recent.push(now);
  requestWindows.set(key, recent);
  if (requestWindows.size > 5000) {
    for (const [windowKey, stamps] of requestWindows) {
      if (stamps.every((stamp) => now - stamp >= windowMs)) requestWindows.delete(windowKey);
    }
  }
  return { allowed: true, retryAfterMs: 0 };
}

interface AuthResponseLike {
  status(code: number): { json(body: unknown): unknown };
  setHeader(name: string, value: string): unknown;
}

export async function requireAuthenticatedUser(
  authorization: string | string[] | undefined,
  res: AuthResponseLike,
  limit?: { scope: string; maxRequests: number; windowMs?: number },
): Promise<string | null> {
  const uid = await verifyFirebaseIdToken(authorization);
  if (!uid) {
    res.status(401).json({ error: 'An active ARSEAR guest session is required.', code: 'AUTH_REQUIRED' });
    return null;
  }
  if (limit) {
    const result = consumeUserRateLimit(uid, limit.scope, limit.maxRequests, limit.windowMs);
    if (!result.allowed) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil(result.retryAfterMs / 1000))));
      res.status(429).json({
        error: 'Too many requests. Please wait briefly and try again.',
        code: 'RATE_LIMITED',
        retryAfterMs: result.retryAfterMs,
      });
      return null;
    }
  }
  return uid;
}
