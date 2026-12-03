import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { AIProviderConfig } from '../../src/core/types.ts';
import { testAIProviderConnection } from '../../src/server/aiService.ts';
import { consumeRateLimit } from '../../src/server/rateLimit.ts';

export const config = { maxDuration: 60 };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!consumeRateLimit(req, res, 'ai-test', 8, 60_000)) return;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }
  const body = (req.body || {}) as { providerConfig?: Partial<AIProviderConfig> };
  const result = await testAIProviderConnection('nvidia', body.providerConfig);
  res.status(result.ok ? 200 : 502).json(result);
}