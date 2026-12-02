import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { transcribeWithGroq } from './groqService.ts';

const GROQ_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';

test('Groq transcription sends multipart audio and normalizes the response', async () => {
  const previousKey = process.env.GROQ_API_KEY;
  const previousFetch = globalThis.fetch;
  let capturedModel = '';
  let capturedTemperature = '';
  process.env.GROQ_API_KEY = 'unit-test-groq-key';
  globalThis.fetch = async (input, init) => {
    assert.equal(String(input), GROQ_URL);
    assert.equal(init?.method, 'POST');
    assert.equal((init?.headers as Record<string, string>)?.Authorization, 'Bearer unit-test-groq-key');
    const form = init?.body as FormData;
    capturedModel = String(form.get('model'));
    capturedTemperature = String(form.get('temperature'));
    assert.ok(form.get('file') instanceof Blob);
    return new Response(JSON.stringify({ text: '  hello from groq  ', language: 'en', duration: 1.25 }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    const result = await transcribeWithGroq({
      audioBase64: Buffer.alloc(1200, 7).toString('base64'),
      mimeType: 'audio/webm',
      model: 'unsupported-model',
    });
    assert.equal(capturedModel, 'whisper-large-v3-turbo');
    assert.equal(capturedTemperature, '0');
    assert.deepEqual(result, { text: 'hello from groq', language: 'en', duration: 1.25 });
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = previousKey;
  }
});

test('Groq rejects malformed and oversized audio before an upstream call', async () => {
  const previousKey = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = 'unit-test-groq-key';
  try {
    await assert.rejects(() => transcribeWithGroq({ audioBase64: 'not-base64!' }), /not valid base64/i);
    await assert.rejects(() => transcribeWithGroq({ audioBase64: 'A'.repeat(4_194_308) }), /3 MB upload limit/i);
  } finally {
    if (previousKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = previousKey;
  }
});
