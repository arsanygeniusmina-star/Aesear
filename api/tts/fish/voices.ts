import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  listFishAudioVoices,
} from '@src/server/ttsService.ts';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const query = typeof req.query.q === 'string' ? req.query.q : '';
  const language = typeof req.query.language === 'string' ? req.query.language : 'en';
  const result = await listFishAudioVoices({ query, language, pageSize: 20 });
  res.json(result);
}