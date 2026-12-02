export type VoiceProfileId =
  | 'american_male'
  | 'british_male'
  | 'american_female'
  | 'british_female';

export type TTSProviderId = 'fish_audio';

export interface VoiceProfile {
  id: VoiceProfileId;
  label: string;
  shortLabel: string;
  gender: 'male' | 'female';
  accent: 'American English' | 'British English';
  langCode: 'en-US' | 'en-GB';
  description: string;
  provider: TTSProviderId;
  fishAudioReferenceId: string;
  fishAudioModelTitle: string;
  browserVoiceHint: string;
  speed: number;
  pitch: number;
  volume: number;
}

export type PersonalityMode = 'auto' | 'friend' | 'scientist';
export type ActivePersonality = 'friend' | 'scientist';

export type MemoryCategory =
  | 'preference'
  | 'interest'
  | 'project'
  | 'context'
  | 'adaptive_behavior';

export interface MemoryRecord {
  id: string;
  userId: string;
  category: MemoryCategory;
  content: string;
  importance: number;
  sourceConversationId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationRecord {
  id: string;
  userId: string;
  title: string;
  summary: string;
  createdAt: string;
  updatedAt: string;
  messageCount?: number;
}

export interface MessageRecord {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  spokenContent?: string;
  personalityUsed?: ActivePersonality;
  voiceUsed?: VoiceProfileId;
  latencyMs?: number | null;
  createdAt: string;
}

/** NVIDIA NIM is the only supported text-generation provider. */
export type AIProviderId = 'nvidia';

export interface AIProviderConfig {
  provider: AIProviderId;
  model: string;
  timeoutMs: number;
  streaming: boolean;
  temperature: number;
  maxTokens: number;
  hasEnvKey?: boolean;
  hasSavedKey?: boolean;
  maskedKey?: string;
}

export interface AppSettings {
  creationDate: string;
  activeVoiceId: VoiceProfileId;
  previousVoiceId: VoiceProfileId;
  defaultVoiceId: VoiceProfileId;
  personalityMode: PersonalityMode;
  activePersonality: ActivePersonality;
  automaticMemoryEnabled: boolean;
  sttLanguage: string;
  halfDuplexEnabled: boolean;
  cardboardEqEnabled: boolean;
  masterVolume: number;
  speechSpeed: number;
  activeAiProvider: 'nvidia';
  fishAudioModel: string;
  /** Legacy Firestore field retained for safe migration; always false. */
  ttsFallbackEnabled: false;
}

export interface PipelineMetrics {
  speechEndedAt?: number;
  sttCompletedAt?: number;
  aiRequestStartedAt?: number;
  firstTokenAt?: number;
  ttsStartedAt?: number;
  firstAudioAt?: number;
  totalResponseMs?: number;
  sttMs?: number;
  aiFirstTokenMs?: number;
  ttsGenerationMs?: number;
}

export interface ErrorLogRecord {
  id: string;
  source: 'stt' | 'tts' | 'ai' | 'audio' | 'db' | 'network' | 'system';
  severity: 'info' | 'warning' | 'error';
  message: string;
  createdAt: string;
}

export type SpokenCommandAction =
  | { type: 'switch_voice'; voiceId: VoiceProfileId; targetLabel: string }
  | { type: 'ask_which_voice' }
  | { type: 'previous_voice' }
  | { type: 'default_voice' }
  | { type: 'set_personality_mode'; mode: PersonalityMode; spokenConfirmation?: string }
  | { type: 'stop_speaking' }
  | { type: 'repeat_last' }
  | { type: 'adjust_speed'; delta: number }
  | { type: 'adjust_volume'; delta: number }
  | { type: 'conversation_followup'; instruction: 'explain_again' | 'simpler' | 'more_details' | 'continue' | 'change_subject' }
  | { type: 'query_system'; query: 'current_voice' | 'current_personality' | 'creator' | 'construction' };
