import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { AIProviderId } from '../../../../src/core/types.ts';
import {
  setServerSecret,
  getServerAIKeySummaries,
} from '../../../../src/server/secretStore.ts';

export default function handler(req: VercelRequest, res: VercelResponse) {
  const provider = req.query.provider as AIProviderId;
  if (!['openrouter', 'nvidia', 'gemini'].includes(provider)) {
    res.status(400).json({ error: 'Unsupported AI provider.' });
    return;
  }
  const { apiKey } = req.body as { apiKey?: string };
  if (typeof apiKey !== 'string') {
    res.status(400).json({ error: 'apiKey must be a string' });
    return;
  }
  setServerSecret(provider, apiKey);
  res.json({ aiKeySummaries: getServerAIKeySummaries() });
}