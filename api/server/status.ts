import type { VercelRequest, VercelResponse } from '@vercel/node';
import { PROVIDER_MODELS } from '../../src/server/aiService.ts';
import { hasFishAudioApiKey } from '../../src/server/ttsService.ts';
import {
  getDefaultPreferredProvider,
  getServerAIKeySummaries,
  hasGroqApiKey,
} from '../../src/server/secretStore.ts';

export default function handler(_req: VercelRequest, res: VercelResponse) {
  res.json({
    dbBackend: 'firebase_firestore',
    defaultProvider: getDefaultPreferredProvider(),
    modelCatalog: PROVIDER_MODELS,
    aiKeySummaries: getServerAIKeySummaries(),
    groqConfigured: hasGroqApiKey(),
    fishAudioConfigured: hasFishAudioApiKey(),
  });
}
