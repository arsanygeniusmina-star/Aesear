import type { VercelRequest, VercelResponse } from '@vercel/node';
import { hasGroqApiKey, setServerSecret } from '../../../src/server/secretStore.ts';
import { requireAuthenticatedUser } from '../../../src/server/requestAuth.ts';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const authenticatedUid = await requireAuthenticatedUser(req.headers.authorization, res, {
    scope: 'groq-key-write',
    maxRequests: 4,
  });
  if (!authenticatedUid) return;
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