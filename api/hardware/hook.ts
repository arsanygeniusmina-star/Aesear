import type { VercelRequest, VercelResponse } from '@vercel/node';
import { consumeRateLimit } from '../../src/server/rateLimit.ts';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!consumeRateLimit(req, res, 'hardware-hook', 20, 60_000)) return;
  const { event, payload } = req.body as { event?: string; payload?: unknown };
  res.json({
    accepted: true,
    note: 'Hardware controller bridge ready for external microcontroller integration.',
    event: event || 'ping',
    receivedAt: new Date().toISOString(),
    hasPayload: Boolean(payload),
  });
}