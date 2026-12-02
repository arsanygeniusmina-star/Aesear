import firebaseConfig from '../../firebase-applet-config.json';

interface FirebaseLookupResponse {
  users?: Array<{
    localId?: string;
    emailVerified?: boolean;
    disabled?: boolean;
  }>;
}

const verifiedTokens = new Map<string, { uid: string; expiresAt: number }>();

/**
 * Verifies a Firebase ID token with Firebase Authentication's accounts:lookup
 * endpoint. Only authenticated accounts with a verified email are accepted,
 * matching the repository's Firestore security specification.
 */
export async function verifyFirebaseIdToken(
  authorization: string | string[] | undefined,
): Promise<string | null> {
  const header = Array.isArray(authorization) ? authorization[0] : authorization;
  const match = typeof header === 'string'
    ? header.match(/^Bearer\s+([^\s]+)$/i)
    : null;
  const token = match?.[1];
  if (!token) return null;

  const cached = verifiedTokens.get(token);
  if (cached && cached.expiresAt > Date.now()) return cached.uid;
  if (cached) verifiedTokens.delete(token);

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
    if (!user?.localId || user.emailVerified !== true || user.disabled === true) {
      return null;
    }

    // Cache successful verification briefly to avoid a lookup on every TTS/STT turn.
    verifiedTokens.set(token, { uid: user.localId, expiresAt: Date.now() + 45_000 });
    if (verifiedTokens.size > 1500) {
      const now = Date.now();
      for (const [key, value] of verifiedTokens) {
        if (value.expiresAt <= now) verifiedTokens.delete(key);
      }
      while (verifiedTokens.size > 1200) {
        const oldest = verifiedTokens.keys().next().value;
        if (!oldest) break;
        verifiedTokens.delete(oldest);
      }
    }
    return user.localId;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function sendAuthRequired(
  res: { status: (code: number) => { json: (body: unknown) => unknown } },
): void {
  res.status(401).json({
    error: 'Sign-in required. Please sign in again with a verified account.',
    code: 'AUTH_REQUIRED',
  });
}
