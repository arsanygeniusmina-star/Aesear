import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  hasFishAudioApiKey,
} from '@src/server/ttsService.ts';
import {
  setServerSecret,
  getServerAIKeySummaries,
} from '@src/server/secretStore.ts';

export default function handler(req: VercelRequest, res: VercelResponse) {
  const { apiKey } = req.body as { apiKey?: string };
  if (typeof apiKey !== 'string') {
    res.status(400).json({ error: 'apiKey must be a string' });
    return;
  }
  setServerSecret('fish_audio_api_key', apiKey);
  res.json({ fishAudioConfigured: hasFishAudioApiKey() });
}