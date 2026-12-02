import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  hasFishAudioApiKey,
} from '@src/server/ttsService';
import { requireAuthenticatedUser } from '../../../src/server/requestAuth.ts';
import {
  setServerSecret,
  getServerAIKeySummaries,
} from '@src/server/secretStore';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const authenticatedUid = await requireAuthenticatedUser(req.headers.authorization, res, {
    scope: 'fish-key-write',
    maxRequests: 4,
  });
  if (!authenticatedUid) return;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }
  if (process.env.VERCEL) {
    res.status(409).json({ error: 'Vercel does not persist keys saved by a function. Add FISH_AUDIO_API_KEY in Project Settings → Environment Variables, then redeploy.' });
    return;
  }
  const { apiKey } = req.body as { apiKey?: string };
  if (typeof apiKey !== 'string' || !apiKey.trim()) {
    res.status(400).json({ error: 'apiKey must be a string' });
    return;
  }
  setServerSecret('fish_audio_api_key', apiKey);
  res.json({ fishAudioConfigured: hasFishAudioApiKey() });
}