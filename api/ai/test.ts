import type { VercelRequest, VercelResponse } from '@vercel/node';
import { testAIProviderConnection } from '../../src/server/aiService.ts';

export const config = { maxDuration: 60 };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }
  const body = (req.body || {}) as { providerConfig?: Record<string, unknown> };
  const result = await testAIProviderConnection('nvidia', body.providerConfig);
  res.status(result.ok ? 200 : 502).json(result);
}
