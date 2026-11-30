import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { AIProviderId, AIProviderConfig } from '../../src/core/types.ts';
import {
  testAIProviderConnection,
} from '../../src/server/aiService.ts';
import {
  getDefaultPreferredProvider,
} from '../../src/server/secretStore.ts';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const { provider, providerConfig } = req.body as {
    provider?: AIProviderId;
    providerConfig?: Partial<AIProviderConfig>;
  };
  const targetProvider: AIProviderId =
    provider && ['openrouter', 'nvidia', 'gemini'].includes(provider)
      ? provider
      : getDefaultPreferredProvider();
  const result = await testAIProviderConnection(targetProvider, providerConfig);
  res.json(result);
}