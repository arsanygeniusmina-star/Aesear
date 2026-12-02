import { Buffer } from 'node:buffer';
import { getGroqApiKey } from './secretStore.ts';

const GROQ_TRANSCRIPTION_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';
const ALLOWED_MODELS = new Set(['whisper-large-v3-turbo', 'whisper-large-v3']);
const ALLOWED_MIME_TYPES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/m4a',
  'audio/ogg',
  'audio/wav',
  'audio/mpeg',
  'audio/mp3',
  'audio/flac',
]);

export interface GroqTranscriptionInput {
  audioBase64: string;
  mimeType?: string;
  fileName?: string;
  model?: string;
  language?: string;
  prompt?: string;
}

export async function transcribeWithGroq(input: GroqTranscriptionInput): Promise<{
  text: string;
  language?: string;
  duration?: number;
}> {
  const apiKey = getGroqApiKey();
  if (!apiKey) throw new Error('GROQ_API_KEY is not configured on the server.');

  if (typeof input.audioBase64 !== 'string' || !input.audioBase64) {
    throw new Error('A valid base64 audio recording is required.');
  }
  const maxAudioBytes = 3 * 1024 * 1024;
  const maxBase64Length = Math.ceil(maxAudioBytes / 3) * 4;
  if (input.audioBase64.length > maxBase64Length) {
    throw new Error('Audio clip exceeds the 3 MB upload limit. Please speak in shorter turns.');
  }
  if (input.audioBase64.length % 4 !== 0 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(input.audioBase64)) {
    throw new Error('The audio recording is not valid base64 data.');
  }
  const audioBuffer = Buffer.from(input.audioBase64, 'base64');
  if (audioBuffer.length < 1000) throw new Error('The recorded audio is too short or empty.');
  if (audioBuffer.length > maxAudioBytes) {
    throw new Error('Audio clip exceeds the 3 MB upload limit. Please speak in shorter turns.');
  }

  const requestedMime = (input.mimeType || 'audio/webm').split(';')[0].toLowerCase();
  const mimeType = ALLOWED_MIME_TYPES.has(requestedMime) ? requestedMime : 'audio/webm';
  const extension = mimeType.includes('mp4') || mimeType.includes('m4a')
    ? 'mp4'
    : mimeType.includes('ogg')
      ? 'ogg'
      : mimeType.includes('wav')
        ? 'wav'
        : mimeType.includes('mpeg') || mimeType.includes('mp3')
          ? 'mp3'
          : mimeType.includes('flac')
            ? 'flac'
            : 'webm';
  const fileName = (input.fileName || 'arsear-voice.' + extension)
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .slice(0, 80) || ('arsear-voice.' + extension);
  const model = ALLOWED_MODELS.has(input.model || '')
    ? input.model!
    : 'whisper-large-v3-turbo';

  const form = new FormData();
  const fileBytes = new Uint8Array(audioBuffer);
  form.append('file', new Blob([fileBytes], { type: mimeType }), fileName);
  form.append('model', model);
  form.append('response_format', 'json');
  form.append('temperature', '0');
  if (input.language && /^[a-z]{2}$/i.test(input.language)) {
    form.append('language', input.language.toLowerCase());
  }
  if (input.prompt?.trim()) {
    form.append('prompt', input.prompt.trim().slice(0, 400));
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 35000);
  try {
    const response = await fetch(GROQ_TRANSCRIPTION_URL, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + apiKey },
      body: form,
      signal: controller.signal,
    });
    if (!response.ok) {
      const errorBody = await response.text().catch(() => '');
      let detail = errorBody.slice(0, 350);
      try {
        const parsed = JSON.parse(errorBody) as { error?: { message?: string } | string };
        if (typeof parsed.error === 'string') detail = parsed.error;
        else if (parsed.error?.message) detail = parsed.error.message;
      } catch {
        // Keep the original response text.
      }
      throw new Error('Groq Whisper HTTP ' + response.status + ': ' + detail);
    }

    const result = await response.json() as {
      text?: string;
      language?: string;
      duration?: number;
    };
    return {
      text: (result.text || '').trim(),
      language: result.language,
      duration: result.duration,
    };
  } finally {
    clearTimeout(timer);
  }
}