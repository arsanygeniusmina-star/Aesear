type RateLimitRequest = {
  headers?: Record<string, string | string[] | undefined>;
  ip?: string;
  socket?: { remoteAddress?: string };
};
type RateLimitResponse = {
  setHeader(name: string, value: string): unknown;
  status(code: number): { json(body: unknown): unknown };
};
const windows = new Map<string, number[]>();

/** Best-effort IP limits. Serverless instances do not share memory; configure provider usage caps too. */
export function consumeRateLimit(req: RateLimitRequest, res: RateLimitResponse, scope: string, maxRequests: number, windowMs = 60_000): boolean {
  const forwarded = req.headers?.['x-forwarded-for'];
  const forwardedIp = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const ip = (typeof forwardedIp === 'string' ? forwardedIp.split(',')[0].trim() : '') || req.ip || req.socket?.remoteAddress || 'unknown';
  const key = `${scope}:${ip}`;
  const now = Date.now();
  const recent = (windows.get(key) ?? []).filter((stamp) => now - stamp < windowMs);
  if (recent.length >= maxRequests) {
    const retryAfterMs = Math.max(1, windowMs - (now - recent[0]));
    windows.set(key, recent);
    res.setHeader('Retry-After', String(Math.max(1, Math.ceil(retryAfterMs / 1000))));
    res.status(429).json({ code: 'RATE_LIMITED', error: 'Too many requests. Please wait briefly and try again.', retryAfterMs });
    return false;
  }
  recent.push(now);
  windows.set(key, recent);
  if (windows.size > 5000) {
    for (const [entry, stamps] of windows) if (stamps.every((stamp) => now - stamp >= windowMs)) windows.delete(entry);
  }
  return true;
}
