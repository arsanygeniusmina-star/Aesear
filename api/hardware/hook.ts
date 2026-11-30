import type { VercelRequest, VercelResponse } from '@vercel/node';

export default function handler(req: VercelRequest, res: VercelResponse) {
  const { event, payload } = req.body as { event?: string; payload?: unknown };
  res.json({
    accepted: true,
    note: 'Hardware controller bridge ready for external microcontroller integration.',
    event: event || 'ping',
    receivedAt: new Date().toISOString(),
    hasPayload: Boolean(payload),
  });
}