import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  listFishAudioVoices,
} from '@src/server/ttsService';
import { requireAuthenticatedUser } from '../../../src/server/requestAuth.ts';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const authenticatedUid = await requireAuthenticatedUser(req.headers.authorization, res, {
    scope: 'fish-voice-search',
    maxRequests: 30,
  });
  if (!authenticatedUid) return;
  const query = typeof req.query.q === 'string' ? req.query.q : '';
  const language = typeof req.query.language === 'string' ? req.query.language : 'en';
  const result = await listFishAudioVoices({ query, language, pageSize: 20 });
  res.json(result);
}