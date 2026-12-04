import type { VercelRequest, VercelResponse } from '@vercel/node';
import { consumeRateLimit } from '../../src/server/rateLimit.ts';
import { synthesizeWithFishAudio } from '../../src/server/ttsService.ts';
import { sanitizeForSpeech } from '../../src/core/speechSanitizer.ts';
import { VOICE_ORDER } from '../../src/core/commands.ts';
import type { VoiceProfileId, VoiceProfile } from '../../src/core/types.ts';

export const config = { maxDuration: 30 };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed.', code: 'METHOD_NOT_ALLOWED' });
    return;
  }
  if (!consumeRateLimit(req, res, 'tts', 40, 60_000)) return;

  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      text?: string;
      voiceId?: VoiceProfileId;
      voiceProfile?: Partial<VoiceProfile>;
      fishAudioModel?: string;
      speed?: number;
      volume?: number;
    };
    const { text, voiceId, voiceProfile, fishAudioModel, speed, volume } = body;

    if (typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ error: 'Text is required for speech synthesis.', code: 'TEXT_REQUIRED' });
      return;
    }
    if (text.length > 4000) {
      res.status(413).json({ error: 'Speech text is too long for one synthesis request.', code: 'TEXT_TOO_LONG' });
      return;
    }

    const targetVoice = voiceId && VOICE_ORDER.includes(voiceId) ? voiceId : 'american_male';
    const cleanText = sanitizeForSpeech(text);
    if (!cleanText.trim()) {
      res.status(400).json({ error: 'There is no speakable text after text cleanup.', code: 'EMPTY_SPEECH_TEXT' });
      return;
    }

    const result = await synthesizeWithFishAudio({
      text: cleanText,
      voiceId: targetVoice,
      voiceProfile,
      fishAudioModel,
      speedOverride: speed,
      volumeOverride: volume,
    });

    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Content-Length', String(result.audioBuffer.length));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-TTS-Provider', 'fish_audio');
    res.setHeader('X-Voice-Profile', targetVoice);
    res.status(200).send(result.audioBuffer);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'TTS synthesis failed';
    const code = msg.startsWith('FISH_AUDIO_NOT_CONFIGURED')
      ? 'FISH_AUDIO_NOT_CONFIGURED'
      : msg.startsWith('VOICE_REFERENCE_UNMAPPED')
        ? 'VOICE_REFERENCE_UNMAPPED'
        : msg.startsWith('FISH_AUDIO_TIMEOUT')
          ? 'FISH_AUDIO_TIMEOUT'
          : msg.startsWith('FISH_AUDIO_EMPTY_AUDIO')
            ? 'FISH_AUDIO_EMPTY_AUDIO'
            : msg.startsWith('FISH_AUDIO_HTTP_')
              ? 'FISH_AUDIO_UPSTREAM_ERROR'
              : 'TTS_SYNTHESIS_FAILED';
    const status = code === 'FISH_AUDIO_NOT_CONFIGURED' || code === 'VOICE_REFERENCE_UNMAPPED'
      ? 422
      : code === 'FISH_AUDIO_TIMEOUT'
        ? 504
        : 502;
    res.status(status).json({ error: msg, code, fallbackAvailable: false });
  }
}
