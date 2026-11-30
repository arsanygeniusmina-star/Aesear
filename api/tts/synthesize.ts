import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  synthesizeWithFishAudio,
} from '@src/server/ttsService.ts';
import { sanitizeForSpeech } from '@src/core/speechSanitizer.ts';
import { VOICE_ORDER } from '@src/core/commands.ts';
import type { VoiceProfileId, VoiceProfile } from '@src/core/types.ts';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const { text, voiceId, voiceProfile, fishAudioModel, speed, volume } = req.body as {
    text?: string;
    voiceId?: VoiceProfileId;
    voiceProfile?: Partial<VoiceProfile>;
    fishAudioModel?: string;
    speed?: number;
    volume?: number;
  };

  if (!text || !text.trim()) {
    res.status(400).json({ error: 'Text is required for speech synthesis.' });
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
      fallbackAvailable: true,
    });
  }
}