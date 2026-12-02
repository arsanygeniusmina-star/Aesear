import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuthenticatedUser } from '../../src/server/requestAuth.ts';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const authenticatedUid = await requireAuthenticatedUser(req.headers.authorization, res, {
    scope: 'hardware-hook',
    maxRequests: 20,
  });
  if (!authenticatedUid) return;
  const { event, payload } = req.body as { event?: string; payload?: unknown };
  res.json({
    accepted: true,
    note: 'Hardware controller bridge ready for external microcontroller integration.',
    event: event || 'ping',
    receivedAt: new Date().toISOString(),
    hasPayload: Boolean(payload),
  });
}