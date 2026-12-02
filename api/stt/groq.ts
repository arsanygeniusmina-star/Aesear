import type { VercelRequest, VercelResponse } from '@vercel/node';
import { hasGroqApiKey } from '../../src/server/secretStore.ts';
import { transcribeWithGroq } from '../../src/server/groqService.ts';
import { requireAuthenticatedUser } from '../../src/server/requestAuth.ts';

export const config = {
  api: { bodyParser: { sizeLimit: '4mb' } },
  maxDuration: 45,
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const authenticatedUid = await requireAuthenticatedUser(req.headers.authorization, res, {
    scope: 'stt',
    maxRequests: 30,
  });
  if (!authenticatedUid) return;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Method not allowed.' });
    return;
  }
  if (!hasGroqApiKey()) {
    res.status(503).json({ code: 'STT_CONFIG_MISSING', error: 'GROQ_API_KEY is not configured on the server.' });
    return;
  }
  const body = (req.body || {}) as {
    audio?: string; mimeType?: string; fileName?: string; language?: string; prompt?: string; model?: string;
  };
  if (!body.audio || typeof body.audio !== 'string') {
    res.status(400).json({ code: 'AUDIO_REQUIRED', error: 'A base64 audio recording is required.' });
    return;
  }
  try {
    const result = await transcribeWithGroq({
      audioBase64: body.audio,
      mimeType: body.mimeType,
      fileName: body.fileName,
      language: body.language,
      prompt: body.prompt,
      model: body.model,
    });
    res.status(200).json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Groq Whisper transcription failed.';
    const missingKey = message.includes('GROQ_API_KEY is not configured');
    res.status(missingKey ? 503 : 502).json({
      code: missingKey ? 'STT_CONFIG_MISSING' : 'STT_TRANSCRIPTION_FAILED',
      error: message,
    });
  }
}