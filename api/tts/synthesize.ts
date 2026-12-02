import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuthenticatedUser } from '../../src/server/requestAuth.ts';

export const config = { maxDuration: 30 };
import {
  synthesizeWithFishAudio,
} from '@src/server/ttsService';
import { sanitizeForSpeech } from '@src/core/speechSanitizer';
import { VOICE_ORDER } from '@src/core/commands';
import type { VoiceProfileId, VoiceProfile } from '@src/core/types';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const authenticatedUid = await requireAuthenticatedUser(req.headers.authorization, res, {
    scope: 'tts',
    maxRequests: 40,
  });
  if (!authenticatedUid) return;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }
  const { text, voiceId, voiceProfile, fishAudioModel, speed, volume } = req.body as {
    text?: string;
    voiceId?: VoiceProfileId;
    voiceProfile?: Partial<VoiceProfile>;
    fishAudioModel?: string;
    speed?: number;
    volume?: number;
  };

  if (typeof text !== 'string' || !text.trim()) {
    res.status(400).json({ error: 'Text is required for speech synthesis.' });
    return;
  }
  if (text.length > 4000) {
    res.status(413).json({ error: 'Speech text is too long for one synthesis request.' });
    return;
  }

  const targetVoice = voiceId && VOICE_ORDER.includes(voiceId) ? voiceId : 'american_male';
  const cleanText = sanitizeForSpeech(text);

  try {
    const result = await synthesizeWithFishAudio({
      text: cleanText,
      voiceId: targetVoice,
      voiceProfile,
      fishAudioModel,
      speedOverride: speed,
      volumeOverride: volume,
    });

    res.setHeader('Content-Type', result.contentType);
    res.setHeader('X-TTS-Provider', 'fish_audio');
    res.setHeader('X-Voice-Profile', targetVoice);
    res.send(result.audioBuffer);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'TTS synthesis failed';
    const code = msg.startsWith('FISH_AUDIO_NOT_CONFIGURED')
      ? 'FISH_AUDIO_NOT_CONFIGURED'
      : msg.startsWith('VOICE_REFERENCE_UNMAPPED')
        ? 'VOICE_REFERENCE_UNMAPPED'
        : 'TTS_SYNTHESIS_FAILED';

    res.status(code === 'TTS_SYNTHESIS_FAILED' ? 502 : 422).json({
      error: msg,
      code,
      fallbackAvailable: false,
    });
  }
}