import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  hasFishAudioApiKey,
} from '../src/server/ttsService.ts';
import {
  getDefaultPreferredProvider,
  getServerAIKeySummaries,
} from '../src/server/secretStore.ts';

export default function handler(_req: VercelRequest, res: VercelResponse) {
  res.json({
    ok: true,
    uptimeSec: Math.round(process.uptime()),
    dbBackend: 'firebase_firestore',
    fishAudioConfigured: hasFishAudioApiKey(),
    aiKeySummaries: getServerAIKeySummaries(),
    defaultProvider: getDefaultPreferredProvider(),
  });
}