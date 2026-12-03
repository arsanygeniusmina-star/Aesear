import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  listFishAudioVoices,
} from '@src/server/ttsService';
import { consumeRateLimit } from '../../../src/server/rateLimit.ts';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!consumeRateLimit(req, res, 'fish-voice-search', 30, 60_000)) return;
  const query = typeof req.query.q === 'string' ? req.query.q : '';
  const language = typeof req.query.language === 'string' ? req.query.language : 'en';
  const result = await listFishAudioVoices({ query, language, pageSize: 20 });
  res.json(result);
}