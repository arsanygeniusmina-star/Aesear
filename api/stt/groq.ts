import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getEffectiveAIKey } from '../../src/server/secretStore.ts';

const GROQ_API_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';
const GROQ_MODELS = ['whisper-large-v3', 'whisper-large-v3-turbo', 'distil-whisper-large-v3-en'] as const;

interface TranscriptionResponse {
  text: string;
  language?: string;
  duration?: number;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const { audio, model, language, prompt } = req.body as {
    audio?: string; // base64 encoded audio
    model?: typeof GROQ_MODELS[number];
    language?: string;
    prompt?: string;
  };

  if (!audio) {
    res.status(400).json({ error: 'Audio data required (base64 encoded)' });
    return;
  }

  const { apiKey } = getEffectiveAIKey('groq');
  if (!apiKey) {
    res.status(400).json({ error: 'Groq API key not configured' });
    return;
  }

  try {
    // Convert base64 to buffer
    const audioBuffer = Buffer.from(audio, 'base64');
    
    // Create form data
    const formData = new FormData();
    const blob = new Blob([audioBuffer], { type: 'audio/webm' });
    formData.append('file', blob, 'audio.webm');
    formData.append('model', model || 'whisper-large-v3-turbo');
    if (language) formData.append('language', language);
    if (prompt) formData.append('prompt', prompt);
    formData.append('response_format', 'json');
    formData.append('temperature', '0');

    const response = await fetch(GROQ_API_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
      },
      body: formData,
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('[GROQ STT] Error:', response.status, errorText);
      res.status(response.status).json({ error: `Groq STT error: ${errorText}` });
      return;
    }

    const data = await response.json() as TranscriptionResponse;
    res.json({ text: data.text, language: data.language, duration: data.duration });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Groq STT failed';
    console.error('[GROQ STT] Error:', msg);
    res.status(500).json({ error: msg });
  }
}