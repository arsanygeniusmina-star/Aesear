import type { VercelRequest, VercelResponse } from '@vercel/node';
import { consumeRateLimit } from '../../src/server/rateLimit.ts';
import { PROVIDER_MODELS } from '../../src/server/aiService.ts';
import { hasFishAudioApiKey } from '../../src/server/ttsService.ts';
import {
  getDefaultPreferredProvider,
  getServerAIKeySummaries,
  hasGroqApiKey,
} from '../../src/server/secretStore.ts';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!consumeRateLimit(req, res, 'status', 60, 60_000)) return;
  res.json({
    dbBackend: 'firebase_firestore',
    defaultProvider: getDefaultPreferredProvider(),
    modelCatalog: PROVIDER_MODELS,
    aiKeySummaries: getServerAIKeySummaries(),
    groqConfigured: hasGroqApiKey(),
    fishAudioConfigured: hasFishAudioApiKey(),
  });
}