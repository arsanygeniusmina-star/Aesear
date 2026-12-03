import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  setServerSecret,
  getServerAIKeySummaries,
} from '../../../../src/server/secretStore.ts';
import { consumeRateLimit } from '../../../../src/server/rateLimit.ts';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!consumeRateLimit(req, res, 'ai-key-write', 4, 60_000)) return;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }
  if (req.query.provider !== 'nvidia') {
    res.status(404).json({ error: 'NVIDIA NIM is the only supported AI brain.' });
    return;
  }
  if (process.env.VERCEL) {
    res.status(409).json({
      error: 'Vercel does not persist keys saved by a function. Add NVIDIA_API_KEY in Project Settings → Environment Variables, then redeploy.',
    });
    return;
  }
  const { apiKey } = (req.body || {}) as { apiKey?: string };
  if (typeof apiKey !== 'string' || !apiKey.trim()) {
    res.status(400).json({ error: 'A non-empty NVIDIA API key is required.' });
    return;
  }
  setServerSecret('nvidia', apiKey);
  res.json({ aiKeySummaries: getServerAIKeySummaries() });
}