import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './config.ts';
import { handleFirestoreError, OperationType } from './errors.tsx';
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

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val) {
    return val;
  }
  return new Date().toISOString();
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function safeId(rawId?: string): string {
  if (rawId && /^[a-zA-Z0-9_-]{1,128}$/.test(rawId)) {
    return rawId;
  }
  return crypto.randomUUID();
}

const DEFAULT_MODEL_BY_PROVIDER: Record<AIProviderId, string> = {
  nvidia: 'nvidia/nemotron-3.5-lightning-30b-a3b',
};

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
    speechSpeed: 1.0,
    activeAiProvider: defaultAiProvider,
    fishAudioModel: 's2.1-pro-free',
  };
}

/**
 * Ensures the authenticated user's root profile, settings, 4 voice profiles,
 * one NVIDIA config, and starter conversation exist in Firestore.
 */
export async function ensureUserSeeded(
  user: User,
  defaultAiProvider: AIProviderId
): Promise<void> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  const settingsRef = doc(db, 'users', uid, 'settings', 'app');

  try {
    const [userSnap, settingsSnap] = await Promise.all([
      getDoc(userRef),
      getDoc(settingsRef),
    ]);

    const batch = writeBatch(db);
    let hasWrites = false;

    if (!userSnap.exists()) {
      batch.set(userRef, {
        uid,
        displayName: (user.displayName || user.email?.split('@')[0] || 'Robot Operator').slice(0, 120),
        email: (user.email || 'operator@arsear.local').slice(0, 254),
        photoURL: (user.photoURL || '').slice(0, 512),
        preferredLanguage: 'en-US',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    }

    if (!settingsSnap.exists()) {
      const defaults = buildDefaultSettings(defaultAiProvider);
      batch.set(settingsRef, {
        userId: uid,
        ...defaults,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    }

    if (settingsSnap.exists()) {
      const existingSettings = settingsSnap.data();
      const settingsMigration: Record<string, unknown> = {};
      if (existingSettings.activeAiProvider !== 'nvidia') {
        settingsMigration.activeAiProvider = 'nvidia';
      }
      if (!existingSettings.fishAudioModel || existingSettings.fishAudioModel === 's2.1-pro') {
        settingsMigration.fishAudioModel = 's2.1-pro-free';
      }
      if ('ttsFallbackEnabled' in existingSettings) {
        settingsMigration.ttsFallbackEnabled = deleteField();
      }
      if (Object.keys(settingsMigration).length > 0) {
        settingsMigration.updatedAt = serverTimestamp();
        batch.update(settingsRef, settingsMigration);
        hasWrites = true;
      }
    }

    // Ensure 4 voice profiles exist and backfill any unmapped Fish Audio IDs
    const voiceSnaps = await Promise.all(
      VOICE_ORDER.map((id) => getDoc(doc(db, 'users', uid, 'voiceProfiles', id)))
    );
    VOICE_ORDER.forEach((id, idx) => {
      const v = DEFAULT_VOICE_PROFILES[id];
      const snap = voiceSnaps[idx];
      if (!snap.exists()) {
        batch.set(doc(db, 'users', uid, 'voiceProfiles', id), {
          id: v.id,
          userId: uid,
          label: v.label.slice(0, 80),
          shortLabel: v.shortLabel.slice(0, 40),
          gender: v.gender,
          accent: v.accent,
          langCode: v.langCode,
          description: v.description.slice(0, 300),
          fishAudioReferenceId: v.fishAudioReferenceId.slice(0, 128),
          fishAudioModelTitle: v.fishAudioModelTitle.slice(0, 120),
          speed: clamp(v.speed, 0.5, 2.0),
          pitch: clamp(v.pitch, 0.5, 2.0),
          volume: clamp(v.volume, 0.05, 1.2),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        hasWrites = true;
      } else {
        const existingData = snap.data();
        const fishAudioReferenceId = String(
          existingData.fishAudioReferenceId || v.fishAudioReferenceId
        ).slice(0, 128);
        const fishAudioModelTitle = String(
          existingData.fishAudioModelTitle || v.fishAudioModelTitle
        ).slice(0, 120);
        const voiceMigration: Record<string, unknown> = {};
        if (existingData.fishAudioReferenceId !== fishAudioReferenceId) {
          voiceMigration.fishAudioReferenceId = fishAudioReferenceId;
        }
        if (existingData.fishAudioModelTitle !== fishAudioModelTitle) {
          voiceMigration.fishAudioModelTitle = fishAudioModelTitle;
        }
        if ('provider' in existingData) voiceMigration.provider = deleteField();
        if ('browserVoiceHint' in existingData) voiceMigration.browserVoiceHint = deleteField();
        if (Object.keys(voiceMigration).length > 0) {
          voiceMigration.updatedAt = serverTimestamp();
          batch.update(doc(db, 'users', uid, 'voiceProfiles', id), voiceMigration);
          hasWrites = true;
        }
      }
    });

    // Keep one text-generation configuration and remove retired provider records.
    const nvidiaRef = doc(db, 'users', uid, 'aiConfigs', 'nvidia');
    const [nvidiaSnap, allAiConfigs] = await Promise.all([
      getDoc(nvidiaRef),
      getDocs(collection(db, 'users', uid, 'aiConfigs')),
    ]);

    allAiConfigs.docs.forEach((configDoc) => {
      if (configDoc.id !== 'nvidia') {
        batch.delete(configDoc.ref);
        hasWrites = true;
      }
    });

    const modelConfig = {
      model: DEFAULT_MODEL_BY_PROVIDER.nvidia,
      timeoutMs: 60000,
      streaming: true,
      temperature: 1,
      maxTokens: 2048,
    };
    if (!nvidiaSnap.exists()) {
      batch.set(nvidiaRef, {
        userId: uid,
        provider: 'nvidia',
        ...modelConfig,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    } else {
      batch.update(nvidiaRef, {
        ...modelConfig,
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    }

    // Ensure at least one conversation exists
    const convQuery = query(
      collection(db, 'users', uid, 'conversations'),
      where('userId', '==', uid)
    );
    const convSnaps = await getDocs(convQuery);
    if (convSnaps.empty) {
      const convId = safeId();
      batch.set(doc(db, 'users', uid, 'conversations', convId), {
        userId: uid,
        title: 'First Activation',
        summary: '',
        messageCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    }

    if (hasWrites) {
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }
}

export interface WorkspaceCallbacks {
  onSettings: (settings: AppSettings) => void;
  onVoiceProfiles: (voices: VoiceProfile[]) => void;
  onAIConfigs: (configs: AIProviderConfig[]) => void;
  onConversations: (conversations: ConversationRecord[]) => void;
  onMemories: (memories: MemoryRecord[]) => void;
  onErrorLogs: (logs: ErrorLogRecord[]) => void;
}

export function subscribeUserWorkspace(
  uid: string,
  callbacks: WorkspaceCallbacks
): Unsubscribe {
  const settingsRef = doc(db, 'users', uid, 'settings', 'app');
  const unsubSettings = onSnapshot(
    settingsRef,
    (snap) => {
      if (!snap.exists()) return;
      const d = snap.data();
      callbacks.onSettings({
        creationDate: String(d.creationDate || ARSEAR_DEFAULT_CREATION_DATE),
        activeVoiceId: d.activeVoiceId as VoiceProfileId,
        previousVoiceId: d.previousVoiceId as VoiceProfileId,
        defaultVoiceId: d.defaultVoiceId as VoiceProfileId,
        personalityMode: d.personalityMode as AppSettings['personalityMode'],
        activePersonality: d.activePersonality as ActivePersonality,
        automaticMemoryEnabled: Boolean(d.automaticMemoryEnabled),
        sttLanguage: String(d.sttLanguage || 'en-US'),
        halfDuplexEnabled: Boolean(d.halfDuplexEnabled),
        cardboardEqEnabled: Boolean(d.cardboardEqEnabled),
        masterVolume: Number(d.masterVolume ?? 0.95),
        speechSpeed: Number(d.speechSpeed ?? 1.0),
        activeAiProvider: 'nvidia',
        fishAudioModel: String(d.fishAudioModel || 's2.1-pro-free'),
      });
    },
    (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}/settings/app`)
  );

  const voicesQuery = query(
    collection(db, 'users', uid, 'voiceProfiles'),
    where('userId', '==', uid)
  );
  const unsubVoices = onSnapshot(
    voicesQuery,
    (snap) => {
      const byId = new Map<VoiceProfileId, VoiceProfile>();
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const id = d.id as VoiceProfileId;
        byId.set(id, {
          id,
          label: String(d.label),
          shortLabel: String(d.shortLabel),
          gender: d.gender as 'male' | 'female',
          accent: d.accent as 'American English' | 'British English',
          langCode: d.langCode as 'en-US' | 'en-GB',
          description: String(d.description),
          fishAudioReferenceId: String(d.fishAudioReferenceId ?? ''),
          fishAudioModelTitle: String(d.fishAudioModelTitle ?? ''),
          speed: Number(d.speed ?? 1.0),
          pitch: Number(d.pitch ?? 1.0),
          volume: Number(d.volume ?? 0.95),
        });
      });
      if (byId.size > 0) {
        callbacks.onVoiceProfiles(
          VOICE_ORDER.map((id) => byId.get(id) ?? DEFAULT_VOICE_PROFILES[id])
        );
      }
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/voiceProfiles`)
  );

  const aiQuery = query(
    collection(db, 'users', uid, 'aiConfigs'),
    where('userId', '==', uid)
  );
  const unsubAI = onSnapshot(
    aiQuery,
    (snap) => {
      const list: AIProviderConfig[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        if (d.provider !== 'nvidia') return;
        list.push({
          provider: 'nvidia',
          model: String(d.model),
          timeoutMs: Number(d.timeoutMs ?? 25000),
          streaming: Boolean(d.streaming),
          temperature: Number(d.temperature ?? 0.7),
          maxTokens: Number(d.maxTokens ?? 420),
        });
      });
      callbacks.onAIConfigs(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/aiConfigs`)
  );

  const convQuery = query(
    collection(db, 'users', uid, 'conversations'),
    where('userId', '==', uid)
  );
  const unsubConvs = onSnapshot(
    convQuery,
    (snap) => {
      const list: ConversationRecord[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        list.push({
          id: docSnap.id,
          userId: String(d.userId),
          title: String(d.title),
          summary: String(d.summary ?? ''),
          messageCount: Number(d.messageCount ?? 0),
          createdAt: toIsoString(d.createdAt),
          updatedAt: toIsoString(d.updatedAt),
        });
      });
      list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      callbacks.onConversations(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/conversations`)
  );

  const memQuery = query(
    collection(db, 'users', uid, 'memories'),
    where('userId', '==', uid)
  );
  const unsubMems = onSnapshot(
    memQuery,
    (snap) => {
      const list: MemoryRecord[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        list.push({
          id: docSnap.id,
          userId: String(d.userId),
          category: d.category as MemoryCategory,
          content: String(d.content),
          importance: Number(d.importance ?? 0.8),
          sourceConversationId: (d.sourceConversationId as string | null) ?? null,
          createdAt: toIsoString(d.createdAt),
          updatedAt: toIsoString(d.updatedAt),
        });
      });
      list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      callbacks.onMemories(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/memories`)
  );

  const logsQuery = query(
    collection(db, 'users', uid, 'errorLogs'),
    where('userId', '==', uid)
  );
  const unsubLogs = onSnapshot(
    logsQuery,
    (snap) => {
      const list: ErrorLogRecord[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        list.push({
          id: docSnap.id,
          source: d.source as ErrorLogRecord['source'],
          severity: d.severity as ErrorLogRecord['severity'],
          message: String(d.message),
          createdAt: toIsoString(d.createdAt),
        });
      });
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      callbacks.onErrorLogs(list.slice(0, 50));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/errorLogs`)
  );

  return () => {
    unsubSettings();
    unsubVoices();
    unsubAI();
    unsubConvs();
    unsubMems();
    unsubLogs();
  };
}

export function subscribeConversationMessages(
  uid: string,
  conversationId: string,
  onMessages: (messages: MessageRecord[]) => void
): Unsubscribe {
  const path = `users/${uid}/conversations/${conversationId}/messages`;
  const msgQuery = query(collection(db, path), where('userId', '==', uid));
  return onSnapshot(
    msgQuery,
    (snap) => {
      const list: MessageRecord[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        list.push({
          id: docSnap.id,
          conversationId: String(d.conversationId),
          role: d.role as MessageRecord['role'],
          content: String(d.content),
          spokenContent: typeof d.spokenContent === 'string' ? d.spokenContent : undefined,
          personalityUsed:
            d.personalityUsed === 'friend' || d.personalityUsed === 'scientist'
              ? d.personalityUsed
              : undefined,
          voiceUsed: typeof d.voiceUsed === 'string' ? (d.voiceUsed as VoiceProfileId) : undefined,
          latencyMs: typeof d.latencyMs === 'number' ? d.latencyMs : null,
          createdAt: toIsoString(d.createdAt),
        });
      });
      list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      onMessages(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function updateUserAppSettings(
  uid: string,
  patch: Partial<AppSettings>
): Promise<void> {
  const path = `users/${uid}/settings/app`;
  const sanitized: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (patch.creationDate !== undefined) sanitized.creationDate = String(patch.creationDate).slice(0, 40);
  if (patch.activeVoiceId !== undefined) sanitized.activeVoiceId = patch.activeVoiceId;
  if (patch.previousVoiceId !== undefined) sanitized.previousVoiceId = patch.previousVoiceId;
  if (patch.defaultVoiceId !== undefined) sanitized.defaultVoiceId = patch.defaultVoiceId;
  if (patch.personalityMode !== undefined) sanitized.personalityMode = patch.personalityMode;
  if (patch.activePersonality !== undefined) sanitized.activePersonality = patch.activePersonality;
  if (patch.automaticMemoryEnabled !== undefined) sanitized.automaticMemoryEnabled = Boolean(patch.automaticMemoryEnabled);
  if (patch.sttLanguage !== undefined) sanitized.sttLanguage = String(patch.sttLanguage).slice(0, 16);
  if (patch.halfDuplexEnabled !== undefined) sanitized.halfDuplexEnabled = Boolean(patch.halfDuplexEnabled);
  if (patch.cardboardEqEnabled !== undefined) sanitized.cardboardEqEnabled = Boolean(patch.cardboardEqEnabled);
  if (patch.masterVolume !== undefined) sanitized.masterVolume = clamp(patch.masterVolume, 0.05, 1.2);
  if (patch.speechSpeed !== undefined) sanitized.speechSpeed = clamp(patch.speechSpeed, 0.5, 2.0);
  if (patch.activeAiProvider !== undefined) sanitized.activeAiProvider = patch.activeAiProvider;
  if (patch.fishAudioModel !== undefined) sanitized.fishAudioModel = String(patch.fishAudioModel).slice(0, 64);

  try {
    await updateDoc(doc(db, 'users', uid, 'settings', 'app'), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateUserVoiceProfile(
  uid: string,
  voiceId: VoiceProfileId,
  patch: Partial<VoiceProfile>
): Promise<void> {
  const path = `users/${uid}/voiceProfiles/${voiceId}`;
  const sanitized: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (patch.fishAudioReferenceId !== undefined) {
    sanitized.fishAudioReferenceId = String(patch.fishAudioReferenceId).trim().slice(0, 128);
  }
  if (patch.fishAudioModelTitle !== undefined) {
    sanitized.fishAudioModelTitle = String(patch.fishAudioModelTitle).trim().slice(0, 120);
  }
  if (patch.speed !== undefined) sanitized.speed = clamp(patch.speed, 0.5, 2.0);
  if (patch.pitch !== undefined) sanitized.pitch = clamp(patch.pitch, 0.5, 2.0);
  if (patch.volume !== undefined) sanitized.volume = clamp(patch.volume, 0.05, 1.2);

  try {
    await updateDoc(doc(db, 'users', uid, 'voiceProfiles', voiceId), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateUserAIConfig(
  uid: string,
  provider: AIProviderId,
  patch: Partial<AIProviderConfig>
): Promise<void> {
  const path = `users/${uid}/aiConfigs/${provider}`;
  const sanitized: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (patch.model !== undefined && patch.model.trim()) {
    sanitized.model = patch.model.trim().slice(0, 160);
  }
  if (patch.timeoutMs !== undefined) sanitized.timeoutMs = Math.round(clamp(patch.timeoutMs, 3000, 120000));
  if (patch.streaming !== undefined) sanitized.streaming = Boolean(patch.streaming);
  if (patch.temperature !== undefined) sanitized.temperature = clamp(patch.temperature, 0.0, 2.0);
  if (patch.maxTokens !== undefined) sanitized.maxTokens = Math.round(clamp(patch.maxTokens, 32, 8192));

  try {
    await updateDoc(doc(db, 'users', uid, 'aiConfigs', provider), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createUserConversation(
  uid: string,
  title = 'New Conversation'
): Promise<string> {
  const id = safeId();
  const path = `users/${uid}/conversations/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'conversations', id), {
      userId: uid,
      title: (title.trim() || 'New Conversation').slice(0, 160),
      summary: '',
      messageCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteUserConversation(
  uid: string,
  conversationId: string
): Promise<void> {
  const convPath = `users/${uid}/conversations/${conversationId}`;
  try {
    const msgsQuery = query(
      collection(db, convPath, 'messages'),
      where('userId', '==', uid)
    );
    const msgSnaps = await getDocs(msgsQuery);
    const batch = writeBatch(db);
    msgSnaps.forEach((m) => batch.delete(m.ref));
    batch.delete(doc(db, 'users', uid, 'conversations', conversationId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, convPath);
  }
}

export async function addUserMessage(
  uid: string,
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
  }
): Promise<string> {
  const msgId = safeId();
  const path = `users/${uid}/conversations/${input.conversationId}/messages/${msgId}`;
  const trimmedContent = input.content.trim().slice(0, 8000);
  if (!trimmedContent) return msgId;

  try {
    const batch = writeBatch(db);
    const msgRef = doc(db, 'users', uid, 'conversations', input.conversationId, 'messages', msgId);
    const convRef = doc(db, 'users', uid, 'conversations', input.conversationId);

    batch.set(msgRef, {
      userId: uid,
      conversationId: input.conversationId,
      role: input.role,
      content: trimmedContent,
      spokenContent: input.spokenContent ? input.spokenContent.slice(0, 8000) : null,
      personalityUsed: input.personalityUsed ?? null,
      voiceUsed: input.voiceUsed ?? null,
      latencyMs:
        typeof input.latencyMs === 'number'
          ? Math.round(clamp(input.latencyMs, 0, 300000))
          : null,
      createdAt: serverTimestamp(),
    });

    const convPatch: Record<string, unknown> = {
      messageCount: increment(1),
      updatedAt: serverTimestamp(),
    };
    if (input.titleUpdate) {
      convPatch.title = input.titleUpdate.slice(0, 160);
    }
    if (input.summaryUpdate !== undefined) {
      convPatch.summary = input.summaryUpdate.slice(0, 2000);
    }
    batch.update(convRef, convPatch);

    await batch.commit();
    return msgId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function createUserMemory(
  uid: string,
  input: {
    category: MemoryCategory;
    content: string;
    importance?: number;
    sourceConversationId?: string | null;
  }
): Promise<string> {
  const id = safeId();
  const path = `users/${uid}/memories/${id}`;
  const cleanContent = input.content.trim().slice(0, 1000);
  if (!cleanContent) return id;

  try {
    await setDoc(doc(db, 'users', uid, 'memories', id), {
      userId: uid,
      category: input.category,
      content: cleanContent,
      importance: clamp(input.importance ?? 0.85, 0, 1),
      sourceConversationId: input.sourceConversationId ? safeId(input.sourceConversationId) : null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateUserMemory(
  uid: string,
  memoryId: string,
  patch: Partial<{ category: MemoryCategory; content: string; importance: number }>
): Promise<void> {
  const path = `users/${uid}/memories/${memoryId}`;
  const sanitized: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.category !== undefined) sanitized.category = patch.category;
  if (patch.content !== undefined && patch.content.trim()) {
    sanitized.content = patch.content.trim().slice(0, 1000);
  }
  if (patch.importance !== undefined) {
    sanitized.importance = clamp(patch.importance, 0, 1);
  }
  try {
    await updateDoc(doc(db, 'users', uid, 'memories', memoryId), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteUserMemory(uid: string, memoryId: string): Promise<void> {
  const path = `users/${uid}/memories/${memoryId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'memories', memoryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function clearAllUserMemories(uid: string): Promise<void> {
  const path = `users/${uid}/memories`;
  try {
    const q = query(collection(db, path), where('userId', '==', uid));
    const snaps = await getDocs(q);
    const batch = writeBatch(db);
    snaps.forEach((s) => batch.delete(s.ref));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function addUserErrorLog(
  uid: string,
  source: ErrorLogRecord['source'],
  severity: ErrorLogRecord['severity'],
  message: string
): Promise<void> {
  const id = safeId();
  const path = `users/${uid}/errorLogs/${id}`;
  const sanitizedMsg = message
    .replace(/sk-[a-zA-Z0-9_-]{8,}/g, '[REDACTED_KEY]')
    .replace(/nvapi-[a-zA-Z0-9_-]{8,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[a-zA-Z0-9._-]+/gi, 'Bearer [REDACTED]')
    .slice(0, 1000);

  try {
    await setDoc(doc(db, 'users', uid, 'errorLogs', id), {
      userId: uid,
      source,
      severity,
      message: sanitizedMsg || 'Unspecified error',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function clearUserErrorLogs(uid: string): Promise<void> {
  const path = `users/${uid}/errorLogs`;
  try {
    const q = query(collection(db, path), where('userId', '==', uid));
    const snaps = await getDocs(q);
    const batch = writeBatch(db);
    snaps.forEach((s) => batch.delete(s.ref));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
