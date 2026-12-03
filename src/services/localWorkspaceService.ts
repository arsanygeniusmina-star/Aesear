import { DEFAULT_VOICE_PROFILES, VOICE_ORDER } from '../core/commands.ts';
import { ARSEAR_DEFAULT_CREATION_DATE } from '../core/identity.ts';
import type {
  ActivePersonality,
  AIProviderConfig,
  AIProviderId,
  AppSettings,
  ConversationRecord,
  ErrorLogRecord,
  MemoryCategory,
  MemoryRecord,
  MessageRecord,
  VoiceProfile,
  VoiceProfileId,
} from '../core/types.ts';

type Listener = () => void;
const CHANGE_EVENT = 'arsear:local-workspace-changed';
const memoryFallback = new Map<string, string>();

const STORAGE = {
  settings: 'arsear.settings.v1',
  voices: 'arsear.voiceProfiles.v1',
  ai: 'arsear.aiConfig.v1',
  conversations: 'arsear.conversations.v1',
  messages: 'arsear.messages.v1',
  memories: 'arsear.memories.v1',
  errors: 'arsear.errorLogs.v1',
} as const;

function readValue<T>(key: string, fallback: T): T {
  try {
    const raw = typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
    const stored = raw ?? memoryFallback.get(key);
    if (!stored) return fallback;
    return JSON.parse(stored) as T;
  } catch {
    const stored = memoryFallback.get(key);
    if (stored) {
      try { return JSON.parse(stored) as T; } catch { /* use fallback */ }
    }
    return fallback;
  }
}

function writeValue<T>(key: string, value: T): void {
  const serialized = JSON.stringify(value);
  memoryFallback.set(key, serialized);
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(key, serialized);
  } catch {
    // Keep the current session functional using an in-memory fallback.
  }
  notify();
}

function notify(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }
}

function makeId(): string {
  try { return crypto.randomUUID(); } catch {
    return `local-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function getMessagesMap(): Record<string, MessageRecord[]> {
  return readValue<Record<string, MessageRecord[]>>(STORAGE.messages, {});
}

export function buildDefaultSettings(defaultAiProvider: AIProviderId): AppSettings {
  return {
    creationDate: ARSEAR_DEFAULT_CREATION_DATE,
    activeVoiceId: 'american_male',
    previousVoiceId: 'american_male',
    defaultVoiceId: 'american_male',
    personalityMode: 'auto',
    activePersonality: 'friend',
    automaticMemoryEnabled: true,
    sttLanguage: 'en-US',
    halfDuplexEnabled: true,
    cardboardEqEnabled: true,
    masterVolume: 0.95,
    speechSpeed: 1,
    activeAiProvider: defaultAiProvider,
    fishAudioModel: 's2.1-pro-free',
  };
}

export interface WorkspaceCallbacks {
  onSettings: (settings: AppSettings) => void;
  onVoiceProfiles: (voices: VoiceProfile[]) => void;
  onAIConfigs: (configs: AIProviderConfig[]) => void;
  onConversations: (conversations: ConversationRecord[]) => void;
  onMemories: (memories: MemoryRecord[]) => void;
  onErrorLogs: (logs: ErrorLogRecord[]) => void;
}

export async function initializeLocalWorkspace(
  _uid: string,
  defaultAiProvider: AIProviderId = 'nvidia',
): Promise<void> {
  if (!readValue<AppSettings | null>(STORAGE.settings, null)) {
    writeValue(STORAGE.settings, buildDefaultSettings(defaultAiProvider));
  }
  if (!readValue<VoiceProfile[] | null>(STORAGE.voices, null)) {
    writeValue(STORAGE.voices, VOICE_ORDER.map((id) => ({ ...DEFAULT_VOICE_PROFILES[id] })));
  }
  if (!readValue<AIProviderConfig[] | null>(STORAGE.ai, null)) {
    writeValue(STORAGE.ai, [{
      provider: 'nvidia',
      model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
      timeoutMs: 60000,
      streaming: true,
      temperature: 1,
      maxTokens: 2048,
    }]);
  }
  if (!readValue<ConversationRecord[] | null>(STORAGE.conversations, null)) {
    const now = new Date().toISOString();
    writeValue(STORAGE.conversations, [{
      id: makeId(),
      userId: 'local-device',
      title: 'First Activation',
      summary: '',
      createdAt: now,
      updatedAt: now,
      messageCount: 0,
    }]);
  }
  if (!readValue<Record<string, MessageRecord[]> | null>(STORAGE.messages, null)) {
    writeValue(STORAGE.messages, {});
  }
  if (!readValue<MemoryRecord[] | null>(STORAGE.memories, null)) {
    writeValue(STORAGE.memories, []);
  }
  if (!readValue<ErrorLogRecord[] | null>(STORAGE.errors, null)) {
    writeValue(STORAGE.errors, []);
  }

  const settings = readValue<AppSettings>(STORAGE.settings, buildDefaultSettings(defaultAiProvider));
  if (settings.activeAiProvider !== 'nvidia') {
    writeValue(STORAGE.settings, { ...settings, activeAiProvider: 'nvidia' });
  }
}

export function subscribeLocalWorkspace(_uid: string, callbacks: WorkspaceCallbacks): () => void {
  const emit = () => {
    callbacks.onSettings(readValue<AppSettings>(STORAGE.settings, buildDefaultSettings('nvidia')));
    callbacks.onVoiceProfiles(readValue<VoiceProfile[]>(STORAGE.voices, VOICE_ORDER.map((id) => ({ ...DEFAULT_VOICE_PROFILES[id] }))));
    callbacks.onAIConfigs(readValue<AIProviderConfig[]>(STORAGE.ai, []));
    callbacks.onConversations(readValue<ConversationRecord[]>(STORAGE.conversations, []));
    callbacks.onMemories(readValue<MemoryRecord[]>(STORAGE.memories, []));
    callbacks.onErrorLogs(readValue<ErrorLogRecord[]>(STORAGE.errors, []));
  };
  emit();
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener(CHANGE_EVENT, emit);
  window.addEventListener('storage', emit);
  return () => {
    window.removeEventListener(CHANGE_EVENT, emit);
    window.removeEventListener('storage', emit);
  };
}

export function subscribeLocalMessages(
  _uid: string,
  conversationId: string,
  onMessages: (messages: MessageRecord[]) => void,
): () => void {
  const emit = () => onMessages(getMessagesMap()[conversationId] ?? []);
  emit();
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener(CHANGE_EVENT, emit);
  window.addEventListener('storage', emit);
  return () => {
    window.removeEventListener(CHANGE_EVENT, emit);
    window.removeEventListener('storage', emit);
  };
}

export async function addLocalMessage(
  _uid: string,
  input: {
    conversationId: string;
    role: MessageRecord['role'];
    content: string;
    spokenContent?: string | null;
    personalityUsed?: ActivePersonality | null;
    voiceUsed?: VoiceProfileId | null;
    latencyMs?: number | null;
    titleUpdate?: string;
    summaryUpdate?: string;
  },
): Promise<string> {
  const content = input.content.trim().slice(0, 8000);
  if (!content) return makeId();
  const id = makeId();
  const now = new Date().toISOString();
  const map = getMessagesMap();
  const message: MessageRecord = {
    id,
    conversationId: input.conversationId,
    role: input.role,
    content,
    ...(input.spokenContent ? { spokenContent: input.spokenContent.slice(0, 8000) } : {}),
    ...(input.personalityUsed ? { personalityUsed: input.personalityUsed } : {}),
    ...(input.voiceUsed ? { voiceUsed: input.voiceUsed } : {}),
    latencyMs: typeof input.latencyMs === 'number' ? Math.round(clamp(input.latencyMs, 0, 300000)) : null,
    createdAt: now,
  };
  map[input.conversationId] = [...(map[input.conversationId] ?? []), message];
  writeValue(STORAGE.messages, map);

  const conversations = readValue<ConversationRecord[]>(STORAGE.conversations, []);
  const updated = conversations.map((conversation) => conversation.id === input.conversationId ? {
    ...conversation,
    ...(input.titleUpdate ? { title: input.titleUpdate.slice(0, 160) } : {}),
    ...(input.summaryUpdate !== undefined ? { summary: input.summaryUpdate.slice(0, 2000) } : {}),
    messageCount: (conversation.messageCount ?? 0) + 1,
    updatedAt: now,
  } : conversation).sort((a,b) => b.updatedAt.localeCompare(a.updatedAt));
  writeValue(STORAGE.conversations, updated);
  return id;
}

export async function createLocalConversation(_uid: string, title = 'New Conversation'): Promise<string> {
  const id = makeId();
  const now = new Date().toISOString();
  const conversations = readValue<ConversationRecord[]>(STORAGE.conversations, []);
  writeValue(STORAGE.conversations, [{
    id, userId: 'local-device', title: (title.trim() || 'New Conversation').slice(0, 160),
    summary: '', createdAt: now, updatedAt: now, messageCount: 0,
  }, ...conversations]);
  return id;
}

export async function deleteLocalConversation(_uid: string, conversationId: string): Promise<void> {
  writeValue(STORAGE.conversations, readValue<ConversationRecord[]>(STORAGE.conversations, []).filter((item) => item.id !== conversationId));
  const messages = getMessagesMap();
  delete messages[conversationId];
  writeValue(STORAGE.messages, messages);
}

export async function createLocalMemory(
  _uid: string,
  input: { category: MemoryCategory; content: string; importance?: number; sourceConversationId?: string | null },
): Promise<string> {
  const content = input.content.trim().slice(0, 1000);
  const id = makeId();
  if (!content) return id;
  const now = new Date().toISOString();
  const memories = readValue<MemoryRecord[]>(STORAGE.memories, []);
  const duplicate = memories.find((memory) => memory.category === input.category && memory.content.toLowerCase() === content.toLowerCase());
  if (duplicate) return duplicate.id;
  writeValue(STORAGE.memories, [{
    id, userId: 'local-device', category: input.category, content,
    importance: clamp(input.importance ?? 0.85, 0, 1),
    sourceConversationId: input.sourceConversationId ?? null,
    createdAt: now, updatedAt: now,
  }, ...memories]);
  return id;
}

export async function updateLocalMemory(
  _uid: string,
  memoryId: string,
  patch: Partial<{ category: MemoryCategory; content: string; importance: number }>,
): Promise<void> {
  const now = new Date().toISOString();
  writeValue(STORAGE.memories, readValue<MemoryRecord[]>(STORAGE.memories, []).map((memory) => memory.id === memoryId ? {
    ...memory,
    ...(patch.category ? { category: patch.category } : {}),
    ...(patch.content?.trim() ? { content: patch.content.trim().slice(0, 1000) } : {}),
    ...(patch.importance !== undefined ? { importance: clamp(patch.importance, 0, 1) } : {}),
    updatedAt: now,
  } : memory));
}

export async function deleteLocalMemory(_uid: string, memoryId: string): Promise<void> {
  writeValue(STORAGE.memories, readValue<MemoryRecord[]>(STORAGE.memories, []).filter((memory) => memory.id !== memoryId));
}

export async function clearAllLocalMemories(_uid: string): Promise<void> {
  writeValue(STORAGE.memories, []);
}

export async function addLocalErrorLog(
  _uid: string,
  source: ErrorLogRecord['source'],
  severity: ErrorLogRecord['severity'],
  message: string,
): Promise<void> {
  const sanitized = message
    .replace(/nvapi-[a-zA-Z0-9_-]{8,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[a-zA-Z0-9._-]+/gi, 'Bearer [REDACTED]')
    .slice(0, 1000) || 'Unspecified error';
  const logs = readValue<ErrorLogRecord[]>(STORAGE.errors, []);
  writeValue(STORAGE.errors, [{ id: makeId(), source, severity, message: sanitized, createdAt: new Date().toISOString() }, ...logs].slice(0, 200));
}

export async function clearLocalErrorLogs(_uid: string): Promise<void> {
  writeValue(STORAGE.errors, []);
}

export async function updateLocalAppSettings(_uid: string, patch: Partial<AppSettings>): Promise<void> {
  const current = readValue<AppSettings>(STORAGE.settings, buildDefaultSettings('nvidia'));
  const next: AppSettings = { ...current, ...patch, activeAiProvider: 'nvidia' };
  if (patch.masterVolume !== undefined) next.masterVolume = clamp(patch.masterVolume, 0.05, 1.2);
  if (patch.speechSpeed !== undefined) next.speechSpeed = clamp(patch.speechSpeed, 0.5, 2);
  writeValue(STORAGE.settings, next);
}

export async function updateLocalVoiceProfile(
  _uid: string,
  voiceId: VoiceProfileId,
  patch: Partial<VoiceProfile>,
): Promise<void> {
  const voices = readValue<VoiceProfile[]>(STORAGE.voices, VOICE_ORDER.map((id) => ({ ...DEFAULT_VOICE_PROFILES[id] })));
  writeValue(STORAGE.voices, voices.map((voice) => voice.id === voiceId ? { ...voice, ...patch, id: voiceId } : voice));
}

export async function updateLocalAIConfig(
  _uid: string,
  provider: AIProviderId,
  patch: Partial<AIProviderConfig>,
): Promise<void> {
  const configs = readValue<AIProviderConfig[]>(STORAGE.ai, []);
  const current = configs.find((config) => config.provider === provider) ?? {
    provider: 'nvidia' as const,
    model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
    timeoutMs: 60000, streaming: true, temperature: 1, maxTokens: 2048,
  };
  const next = {
    ...current,
    ...patch,
    timeoutMs: clamp(patch.timeoutMs ?? current.timeoutMs, 3000, 120000),
    temperature: clamp(patch.temperature ?? current.temperature, 0, 2),
    maxTokens: Math.round(clamp(patch.maxTokens ?? current.maxTokens, 32, 8192)),
    provider: 'nvidia' as const,
  };
  writeValue(STORAGE.ai, [next]);
}

export function getLocalWorkspaceExport(): string {
  return JSON.stringify({
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    settings: readValue(STORAGE.settings, buildDefaultSettings('nvidia')),
    voiceProfiles: readValue<VoiceProfile[]>(STORAGE.voices, []),
    aiConfigs: readValue<AIProviderConfig[]>(STORAGE.ai, []),
    conversations: readValue<ConversationRecord[]>(STORAGE.conversations, []),
    messages: getMessagesMap(),
    memories: readValue<MemoryRecord[]>(STORAGE.memories, []),
    errorLogs: readValue<ErrorLogRecord[]>(STORAGE.errors, []),
  }, null, 2);
}

export function importLocalWorkspaceExport(raw: string): void {
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  if (parsed.schemaVersion !== 1 || !Array.isArray(parsed.conversations) || !Array.isArray(parsed.memories) || !Array.isArray(parsed.voiceProfiles) || !parsed.settings || typeof parsed.settings !== 'object') {
    throw new Error('This file is not a valid ARSEAR local backup.');
  }
  writeValue(STORAGE.settings, parsed.settings);
  writeValue(STORAGE.voices, parsed.voiceProfiles);
  writeValue(STORAGE.ai, Array.isArray(parsed.aiConfigs) ? parsed.aiConfigs : []);
  writeValue(STORAGE.conversations, parsed.conversations);
  writeValue(STORAGE.messages, parsed.messages && typeof parsed.messages === 'object' ? parsed.messages : {});
  writeValue(STORAGE.memories, parsed.memories);
  writeValue(STORAGE.errors, Array.isArray(parsed.errorLogs) ? parsed.errorLogs : []);
}
