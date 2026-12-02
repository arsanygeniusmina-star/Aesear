import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuthenticatedUser } from '../../src/server/requestAuth.ts';
import { PROVIDER_MODELS } from '../../src/server/aiService.ts';
import { hasFishAudioApiKey } from '../../src/server/ttsService.ts';
import {
  getDefaultPreferredProvider,
  getServerAIKeySummaries,
  hasGroqApiKey,
} from '../../src/server/secretStore.ts';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const authenticatedUid = await requireAuthenticatedUser(req.headers.authorization, res, {
    scope: 'status',
    maxRequests: 60,
  });
  if (!authenticatedUid) return;
  res.json({
    dbBackend: 'firebase_firestore',
    defaultProvider: getDefaultPreferredProvider(),
    modelCatalog: PROVIDER_MODELS,
    aiKeySummaries: getServerAIKeySummaries(),
    groqConfigured: hasGroqApiKey(),
    fishAudioConfigured: hasFishAudioApiKey(),
  });
}