import type { VercelRequest, VercelResponse } from '@vercel/node';
import { hasGroqApiKey, setServerSecret } from '../../../src/server/secretStore.ts';
import { consumeRateLimit } from '../../../src/server/rateLimit.ts';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!consumeRateLimit(req, res, 'groq-key-write', 4, 60_000)) return;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }
  if (process.env.VERCEL) {
    res.status(409).json({
      error: 'Vercel does not persist keys saved by a function. Add GROQ_API_KEY in Project Settings → Environment Variables, then redeploy.',
    });
    return;
  }
  const { apiKey } = (req.body || {}) as { apiKey?: string };
  if (typeof apiKey !== 'string' || !apiKey.trim()) {
    res.status(400).json({ error: 'A non-empty Groq API key is required.' });
    return;
  }
  setServerSecret('groq', apiKey);
  res.json({ groqConfigured: hasGroqApiKey() });
}