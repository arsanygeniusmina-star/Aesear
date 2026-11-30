import type {
  SpokenCommandAction,
  VoiceProfile,
  VoiceProfileId,
} from './types.ts';

export const DEFAULT_VOICE_PROFILES: Record<VoiceProfileId, VoiceProfile> = {
  american_male: {
    id: 'american_male',
    label: 'American Male',
    shortLabel: 'US Male',
    gender: 'male',
    accent: 'American English',
    langCode: 'en-US',
    description:
      'Youthful, clear conversational American English male voice with crisp presence.',
    provider: 'fish_audio',
    fishAudioReferenceId: '802e3bc2b27e49c2995d23ef70e6ac89',
    fishAudioModelTitle: 'Energetic Male · Fish Audio US',
    browserVoiceHint: 'en-US male',
    speed: 1.0,
    pitch: 0.96,
    volume: 0.95,
  },
  british_male: {
    id: 'british_male',
    label: 'British Male',
    shortLabel: 'UK Male',
    gender: 'male',
    accent: 'British English',
    langCode: 'en-GB',
    description:
      'Refined, calm, articulate British English male voice for companion and science dialogue.',
    provider: 'fish_audio',
    fishAudioReferenceId: '65c0b8155c464a648161af8877404f11',
    fishAudioModelTitle: 'Brian British · Fish Audio UK',
    browserVoiceHint: 'en-GB male',
    speed: 1.0,
    pitch: 0.95,
    volume: 0.95,
  },
  american_female: {
    id: 'american_female',
    label: 'American Female',
    shortLabel: 'US Female',
    gender: 'female',
    accent: 'American English',
    langCode: 'en-US',
    description:
      'Warm, smooth, expressive conversational American English female voice.',
    provider: 'fish_audio',
    fishAudioReferenceId: 'f6a19fe5ab494e1fa51bb1476d583a44',
    fishAudioModelTitle: 'Abby US Woman · Fish Audio US',
    browserVoiceHint: 'en-US female',
    speed: 1.0,
    pitch: 1.04,
    volume: 0.95,
  },
  british_female: {
    id: 'british_female',
    label: 'British Female',
    shortLabel: 'UK Female',
    gender: 'female',
    accent: 'British English',
    langCode: 'en-GB',
    description:
      'Friendly, clear, expressive British English conversational voice with a bright delivery.',
    provider: 'fish_audio',
    fishAudioReferenceId: 'b85455e9d73e492d95c554176a8913df',
    fishAudioModelTitle: 'British Woman Accent · Fish Audio',
    browserVoiceHint: 'en-GB female',
    speed: 1.0,
    pitch: 1.04,
    volume: 0.95,
  },
};

export const VOICE_ORDER: VoiceProfileId[] = [
  'american_male',
  'british_male',
  'american_female',
  'british_female',
];

function matchVoiceTarget(text: string): VoiceProfileId | null {
  const s = text.toLowerCase();

  if (/\b(first|one|1)\b/.test(s) && /\bvoice\b/.test(s)) {
    return 'american_male';
  }
  if (/\b(second|two|2)\b/.test(s) && /\bvoice\b/.test(s)) {
    return 'british_male';
  }
  if (/\b(third|three|3)\b/.test(s) && /\bvoice\b/.test(s)) {
    return 'american_female';
  }
  if (/\b(fourth|four|4)\b/.test(s) && /\bvoice\b/.test(s)) {
    return 'british_female';
  }

  const isAmerican = /\b(american|us|u\.s\.|states)\b/.test(s);
  const isBritish = /\b(british|uk|u\.k\.|english|england)\b/.test(s);
  const isMale = /\b(male|man|guy|boy)\b/.test(s);
  const isFemale = /\b(female|woman|girl|lady)\b/.test(s);

  if (isAmerican && isMale) return 'american_male';
  if (isBritish && isMale) return 'british_male';
  if (isAmerican && isFemale) return 'american_female';
  if (isBritish && isFemale) return 'british_female';

  return null;
}

export function parseSpokenCommand(rawText: string): SpokenCommandAction | null {
  const text = rawText.trim().replace(/[.!?]+$/g, '').trim();
  const lower = text.toLowerCase();

  if (!lower) return null;

  // Audio playback controls
  if (/^(stop speaking|stop talking|be quiet|quiet|shut up|stop|hush)$/i.test(lower)) {
    return { type: 'stop_speaking' };
  }
  if (/^(repeat that|say that again|repeat|what did you say)$/i.test(lower)) {
    return { type: 'repeat_last' };
  }
  if (/\b(speak more slowly|talk slower|slow down|slower voice|speak slower)\b/i.test(lower)) {
    return { type: 'adjust_speed', delta: -0.1 };
  }
  if (/\b(speak faster|talk faster|speed up)\b/i.test(lower)) {
    return { type: 'adjust_speed', delta: 0.1 };
  }
  if (/\b(speak louder|turn up(?: the)? volume|volume up|louder)\b/i.test(lower)) {
    return { type: 'adjust_volume', delta: 0.15 };
  }
  if (/\b(lower(?: your)? volume|speak quieter|turn down(?: the)? volume|volume down|softer)\b/i.test(lower)) {
    return { type: 'adjust_volume', delta: -0.15 };
  }

  // Voice switching commands
  if (/\b(return to (?:your )?previous voice|previous voice|switch back(?: to)? previous voice)\b/i.test(lower)) {
    return { type: 'previous_voice' };
  }
  if (/\b(use (?:your )?default voice|reset(?: your)? voice|default voice)\b/i.test(lower)) {
    return { type: 'default_voice' };
  }

  if (
    /\b(change|switch|set|use)\b.*\bvoice\b/i.test(lower) ||
    /\bvoice\b.*\b(one|two|three|four|1|2|3|4|first|second|third|fourth)\b/i.test(lower)
  ) {
    const target = matchVoiceTarget(lower);
    if (target) {
      return {
        type: 'switch_voice',
        voiceId: target,
        targetLabel: DEFAULT_VOICE_PROFILES[target].label,
      };
    }
    if (/^(change|switch) your voice$/i.test(lower) || /\bchange (?:your )?voice\b/i.test(lower)) {
      return { type: 'ask_which_voice' };
    }
  }

  // Personality switching commands
  if (/\b(switch to|enable|activate|use)\s+friend\s*(mode|personality)?\b/i.test(lower) || /\blet'?s talk casually\b/i.test(lower)) {
    return {
      type: 'set_personality_mode',
      mode: 'friend',
      spokenConfirmation: "Sure thing, let's chat casually in Friend mode.",
    };
  }
  if (/\b(switch to|enable|activate|use)\s+scientist\s*(mode|personality)?\b/i.test(lower) || /\bbe more scientific\b/i.test(lower)) {
    return {
      type: 'set_personality_mode',
      mode: 'scientist',
      spokenConfirmation: 'Scientist mode is now active. What would you like to explore?',
    };
  }
  if (/\b(return to|switch to|enable|restore)\s+auto(matic)?\s*(mode|personality|switching)?\b/i.test(lower)) {
    return {
      type: 'set_personality_mode',
      mode: 'auto',
      spokenConfirmation: 'Automatic personality switching is back on.',
    };
  }

  // System inspection commands
  if (/\b(tell me|what is|what's)\s+(your )?current voice\b/i.test(lower)) {
    return { type: 'query_system', query: 'current_voice' };
  }
  if (/\b(tell me|what is|what's)\s+(your )?current personality\b/i.test(lower)) {
    return { type: 'query_system', query: 'current_personality' };
  }

  // Conversation flow shortcuts (still routed through AI with explicit directive)
  if (/^(explain that again|say it another way)$/i.test(lower)) {
    return { type: 'conversation_followup', instruction: 'explain_again' };
  }
  if (/^(make it simpler|simplify that|simpler please|eli5)$/i.test(lower)) {
    return { type: 'conversation_followup', instruction: 'simpler' };
  }
  if (/^(give me more details|more details|tell me more|elaborate)$/i.test(lower)) {
    return { type: 'conversation_followup', instruction: 'more_details' };
  }
  if (/^(continue|go on|keep going)$/i.test(lower)) {
    return { type: 'conversation_followup', instruction: 'continue' };
  }
  if (/^(change the subject|new topic|talk about something else)$/i.test(lower)) {
    return { type: 'conversation_followup', instruction: 'change_subject' };
  }

  return null;
}
