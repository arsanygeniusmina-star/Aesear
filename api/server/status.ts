import type { VercelRequest, VercelResponse } from '@vercel/node';
import { verifyFirebaseIdToken } from '../../src/server/requestAuth.ts';
import { PROVIDER_MODELS } from '../../src/server/aiService.ts';
import { hasFishAudioApiKey } from '../../src/server/ttsService.ts';
import {
  getDefaultPreferredProvider,
  getServerAIKeySummaries,
  hasGroqApiKey,
} from '../../src/server/secretStore.ts';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!(await verifyFirebaseIdToken(req.headers.authorization))) {
    res.status(401).json({ error: 'Sign-in required.', code: 'AUTH_REQUIRED' });
    return;
  }
  res.json({
    dbBackend: 'firebase_firestore',
    defaultProvider: getDefaultPreferredProvider(),
    modelCatalog: PROVIDER_MODELS,
    aiKeySummaries: getServerAIKeySummaries(),
    groqConfigured: hasGroqApiKey(),
    fishAudioConfigured: hasFishAudioApiKey(),
  });
}
