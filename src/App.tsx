import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  AudioLines,
  Brain,
  Check,
  BookOpen,
  LayoutGrid,
  Mic,
  Sliders,
} from 'lucide-react';
import { CompanionView, type RobotLoopState } from './components/CompanionView.tsx';
import { VoiceStudioView } from './components/VoiceStudioView.tsx';
import { MemoryView } from './components/MemoryView.tsx';
import { AISettingsView } from './components/AISettingsView.tsx';
import { PersonalityView } from './components/PersonalityView.tsx';
import { DiagnosticsView } from './components/DiagnosticsView.tsx';
import { GlassBottomSheet } from './components/GlassBottomSheet.tsx';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton.tsx';
import {
  GroqWhisperController,
  inspectAudioHardware,
  type AudioDeviceSummary,
} from './services/sttService.ts';
import { audioPlayer, type PreparedSpeech } from './services/audioPlayerService.ts';
import { DEFAULT_VOICE_PROFILES } from './core/commands.ts';
import {
  addLocalErrorLog,
  addLocalMessage,
  buildDefaultSettings,
  clearAllLocalMemories,
  clearLocalErrorLogs,
  createLocalConversation,
  createLocalMemory,
  deleteLocalConversation,
  deleteLocalMemory,
  initializeLocalWorkspace,
  subscribeLocalMessages,
  subscribeLocalWorkspace,
  updateLocalAIConfig,
  updateLocalAppSettings,
  updateLocalMemory,
  updateLocalVoiceProfile,
} from './services/localWorkspaceService.ts';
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
  PipelineMetrics,
  VoiceProfile,
  VoiceProfileId,
} from './core/types.ts';

type NavTab =
  | 'companion'
  | 'voices'
  | 'memory'
  | 'ai'
  | 'personality'
  | 'diagnostics';

interface ModelCatalogItem {
  id: string;
  label: string;
  contextWindow: string;
}

interface ServerStatusPayload {
  fishAudioConfigured: boolean;
  aiKeySummaries: Record<
    AIProviderId,
    { hasEnvKey: boolean; hasSavedKey: boolean; maskedKey: string }
  >;
  defaultProvider: AIProviderId;
  modelCatalog: Record<AIProviderId, ModelCatalogItem[]>;
  groqConfigured: boolean;
}

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'companion', label: 'Companion', shortLabel: 'Voice', icon: Mic },
  { id: 'voices', label: 'Voices', shortLabel: 'Voices', icon: AudioLines },
  { id: 'memory', label: 'Memory', shortLabel: 'Memory', icon: BookOpen },
  { id: 'ai', label: 'AI Brain', shortLabel: 'AI', icon: Brain },
  { id: 'personality', label: 'Personality', shortLabel: 'Persona', icon: Sliders },
  { id: 'diagnostics', label: 'Diagnostics', shortLabel: 'Diag', icon: Activity },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('companion');
  const [quickHubOpen, setQuickHubOpen] = useState(false);

  // Local, device-scoped workspace. No accounts or authentication are used.
  const [appReady, setAppReady] = useState(false);
  const [user] = useState<{ uid: string }>({ uid: 'local-device' });
  const [localWorkspaceReady, setLocalWorkspaceReady] = useState(false);

  // Browser-local workspace state
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [voiceProfiles, setVoiceProfiles] = useState<VoiceProfile[]>(
    Object.values(DEFAULT_VOICE_PROFILES)
  );
  const [rawAiConfigs, setRawAiConfigs] = useState<AIProviderConfig[]>([]);
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string>('');
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [memories, setMemories] = useState<MemoryRecord[]>([]);
  const [errorLogs, setErrorLogs] = useState<ErrorLogRecord[]>([]);

  // Server Capabilities & Key Summaries (keys remain server-side)
  const [modelCatalog, setModelCatalog] = useState<
    Record<AIProviderId, ModelCatalogItem[]>
  >({ nvidia: [] });
  const [aiKeySummaries, setAiKeySummaries] = useState<
    Record<AIProviderId, { hasEnvKey: boolean; hasSavedKey: boolean; maskedKey: string }>
  >({ nvidia: { hasEnvKey: false, hasSavedKey: false, maskedKey: '' } });
  const [fishAudioConfigured, setFishAudioConfigured] = useState(false);
  const [groqConfigured, setGroqConfigured] = useState(false);

  // Voice & Audio State
  const [loopState, setLoopState] = useState<RobotLoopState>('idle');
  const [handsFreeActive, setHandsFreeActive] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [streamingReply, setStreamingReply] = useState('');
  const [lastTtsEngine, setLastTtsEngine] = useState<
    'fish_audio' | 'none'
  >('none');
  const [pipelineMetrics, setPipelineMetrics] = useState<PipelineMetrics | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [hardwareSummary, setHardwareSummary] = useState<AudioDeviceSummary>({
    microphones: [],
    speakers: [],
    bluetoothLikelyConnected: false,
    permissionState: 'unknown',
  });

  const sttRef = useRef<GroqWhisperController | null>(null);
  const userRef = useRef<{ uid: string } | null>(null);
  const settingsRef = useRef<AppSettings | null>(null);
  const voiceProfilesRef = useRef<VoiceProfile[]>(voiceProfiles);
  const aiProvidersRef = useRef<AIProviderConfig[]>([]);
  const conversationsRef = useRef<ConversationRecord[]>([]);
  const activeConversationIdRef = useRef<string>(activeConversationId);
  const messagesRef = useRef<MessageRecord[]>(messages);
  const memoriesRef = useRef<MemoryRecord[]>(memories);
  const handsFreeRef = useRef<boolean>(handsFreeActive);
  const streamingSpeechRef = useRef<boolean>(false);

  const aiProviders = useMemo<AIProviderConfig[]>(() => {
    const cfg = rawAiConfigs.find((item) => item.provider === 'nvidia');
    const summary = aiKeySummaries.nvidia;
    return [{
      provider: 'nvidia',
      model: cfg?.model ?? 'nvidia/nemotron-3.5-lightning-30b-a3b',
      timeoutMs: cfg?.timeoutMs ?? 60000,
      streaming: cfg?.streaming ?? true,
      temperature: cfg?.temperature ?? 1,
      maxTokens: cfg?.maxTokens ?? 2048,
      hasEnvKey: summary?.hasEnvKey ?? false,
      hasSavedKey: summary?.hasSavedKey ?? false,
      maskedKey: summary?.maskedKey ?? '',
    }];
  }, [rawAiConfigs, aiKeySummaries]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    voiceProfilesRef.current = voiceProfiles;
  }, [voiceProfiles]);
  useEffect(() => {
    aiProvidersRef.current = aiProviders;
  }, [aiProviders]);
  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);
  useEffect(() => {
    activeConversationIdRef.current = activeConversationId;
  }, [activeConversationId]);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  useEffect(() => {
    memoriesRef.current = memories;
  }, [memories]);
  useEffect(() => {
    handsFreeRef.current = handsFreeActive;
  }, [handsFreeActive]);

  const activeVoice = useMemo(() => {
    const id = settings?.activeVoiceId ?? 'american_male';
    return (
      voiceProfiles.find((v) => v.id === id) ?? DEFAULT_VOICE_PROFILES.american_male
    );
  }, [settings?.activeVoiceId, voiceProfiles]);

  const refreshServerStatus = useCallback(async (): Promise<ServerStatusPayload | null> => {
    try {
      const res = await fetch('/api/server/status');
      if (!res.ok) return null;
      const data = (await res.json()) as ServerStatusPayload;
      setFishAudioConfigured(data.fishAudioConfigured);
      setGroqConfigured(Boolean(data.groqConfigured));
      setAiKeySummaries(data.aiKeySummaries);
      setModelCatalog(data.modelCatalog);
      return data;
    } catch {
      return null;
    }
  }, []);

  // Initialize ARSEAR directly from browser-local storage. No account or database request is made.
  useEffect(() => {
    let cancelled = false;

    const initialize = async () => {
      const [serverStatus, audioSummary] = await Promise.all([
        refreshServerStatus(),
        inspectAudioHardware().catch(() => ({
          microphones: [],
          speakers: [],
          bluetoothLikelyConnected: false,
          permissionState: 'unknown' as const,
        })),
      ]);

      await initializeLocalWorkspace(user.uid, serverStatus?.defaultProvider ?? 'nvidia');
      if (cancelled) return;

      setHardwareSummary(audioSummary);
      setAppReady(true);
      setLocalWorkspaceReady(true);
    };

    void initialize().catch((err) => {
      if (cancelled) return;
      setLastError(
        err instanceof Error
          ? err.message
          : 'Unable to initialize ARSEAR local workspace.'
      );
      setSettings(buildDefaultSettings('nvidia'));
      setAppReady(true);
      setLocalWorkspaceReady(true);
    });

    return () => {
      cancelled = true;
    };
  }, [refreshServerStatus, user.uid]);

  // Subscribe to browser-local settings and collections.
  useEffect(() => {
    if (!appReady) return;

    return subscribeLocalWorkspace(user.uid, {
      onSettings: setSettings,
      onVoiceProfiles: setVoiceProfiles,
      onAIConfigs: setRawAiConfigs,
      onConversations: (nextConvs) => {
        setConversations(nextConvs);
        setActiveConversationId((prevId) => {
          if (prevId && nextConvs.some((conversation) => conversation.id === prevId)) {
            return prevId;
          }
          return nextConvs[0]?.id ?? '';
        });
      },
      onMemories: setMemories,
      onErrorLogs: setErrorLogs,
    });
  }, [appReady, user.uid]);

  // Load the selected conversation from local storage and update it on local changes.
  useEffect(() => {
    if (!localWorkspaceReady || !activeConversationId) {
      setMessages([]);
      return;
    }

    return subscribeLocalMessages(user.uid, activeConversationId, setMessages);
  }, [localWorkspaceReady, user.uid, activeConversationId]);

  const speakResponse = useCallback(
    async (
      text: string,
      targetVoiceId?: VoiceProfileId,
      overrideSettings?: AppSettings,
      timingBase?: PipelineMetrics,
      preparedAudio?: Promise<PreparedSpeech | null>
    ) => {
      const currentSettings = overrideSettings ?? settingsRef.current;
      if (!currentSettings) return;

      const vId = targetVoiceId ?? currentSettings.activeVoiceId;
      const profile =
        voiceProfilesRef.current.find((v) => v.id === vId) ??
        DEFAULT_VOICE_PROFILES.american_male;

      if (currentSettings.halfDuplexEnabled) {
        sttRef.current?.suspendForPlayback();
      }
      setLoopState('speaking');

      const ttsStart = performance.now();
      try {
        const speakOptions = {
          text,
          voiceProfile: profile,
          fishAudioModel: currentSettings.fishAudioModel,
          speed: currentSettings.speechSpeed,
          volume: currentSettings.masterVolume,
          cardboardEqEnabled: currentSettings.cardboardEqEnabled,
          onStart: (usedEngine: 'fish_audio', firstAudioAt: number) => {
            setLastTtsEngine(usedEngine);
            if (timingBase) {
              setPipelineMetrics({
                ...timingBase,
                ttsStartedAt: ttsStart,
                firstAudioAt,
                ttsGenerationMs: Math.round(firstAudioAt - ttsStart),
              });
            }
          },
          onEnd: () => {
            if (streamingSpeechRef.current) return;
            if (handsFreeRef.current) {
              setLoopState('listening');
              sttRef.current?.resumeAfterPlayback();
            } else {
              setLoopState('idle');
            }
          },
          onError: (msg: string) => {
            setLastError(msg);
          },
        };
        const prepared = preparedAudio ? await preparedAudio : null;
        const engine = preparedAudio
          ? await audioPlayer.playPreparedSpeech(prepared, speakOptions)
          : await audioPlayer.speak(speakOptions);
        setLastTtsEngine(engine);
      } catch (err) {
        setLastError(
          err instanceof Error ? err.message : 'Audio playback error occurred.'
        );
        if (handsFreeRef.current) {
          setLoopState('listening');
          sttRef.current?.resumeAfterPlayback();
        } else {
          setLoopState('idle');
        }
      }
    },
    []
  );

  const handleSendMessage = useCallback(
    async (rawText: string, speechEndedAt?: number) => {
      const currentUser = userRef.current;
      const text = rawText.trim();
      const convId = activeConversationIdRef.current;
      if (!currentUser || !text || !convId) return;

      await audioPlayer.unlockAudio();
      audioPlayer.stop();
      setLastError(null);
      setInterimTranscript('');

      if (settingsRef.current?.halfDuplexEnabled) {
        sttRef.current?.suspendForPlayback();
      }

      setLoopState('processing');
      setStreamingReply('');

      const aiRequestStartedAt = performance.now();
      const priorMessages = messagesRef.current.slice(-1);
      const currentConv = conversationsRef.current.find((c) => c.id === convId);
      const shouldRenameTitle =
        priorMessages.length === 0 &&
        (currentConv?.title === 'First Activation' ||
          currentConv?.title === 'New Conversation');
      const titleUpdate = shouldRenameTitle
        ? text.slice(0, 48) + (text.length > 48 ? '...' : '')
        : undefined;

      // Persist the user message immediately in local browser storage
      await addLocalMessage(currentUser.uid, {
        conversationId: convId,
        role: 'user',
        content: text,
        titleUpdate,
      });

      let latestSettings = settingsRef.current;
      let latestMetrics: PipelineMetrics = {
        speechEndedAt,
        aiRequestStartedAt,
      };
      let pendingSummaryUpdate: string | undefined;
      let speechBuffer = '';
      let speechBatch = '';
      let speechBatchSentences = 0;
      let speechQueue: Promise<void> = Promise.resolve();
      let speechChunkQueued = false;
      let firstSpeechChunkDispatched = false;
      let pendingUiText = '';
      let uiFlushFrame: number | null = null;
      const flushStreamingText = () => {
        if (uiFlushFrame !== null) {
          cancelAnimationFrame(uiFlushFrame);
          uiFlushFrame = null;
        }
        if (pendingUiText) {
          const pending = pendingUiText;
          pendingUiText = '';
          setStreamingReply((previous) => previous + pending);
        }
      };
      const queueStreamingText = (delta: string) => {
        pendingUiText += delta;
        if (uiFlushFrame !== null) return;
        uiFlushFrame = requestAnimationFrame(() => {
          uiFlushFrame = null;
          const pending = pendingUiText;
          pendingUiText = '';
          if (pending) setStreamingReply((previous) => previous + pending);
        });
      };
      const discardPendingStreamingText = () => {
        if (uiFlushFrame !== null) cancelAnimationFrame(uiFlushFrame);
        uiFlushFrame = null;
        pendingUiText = '';
      };
      streamingSpeechRef.current = true;
      const queueSpeechChunk = (chunk: string) => {
        const cleanChunk = chunk.trim();
        if (!cleanChunk) return;
        speechChunkQueued = true;
        // Start Fish Audio synthesis immediately, in parallel with the current
        // playback. The playback queue waits for each prepared clip in order,
        // so network latency is hidden behind the audio already being spoken.
        const currentSettings = latestSettings;
        const voiceId = currentSettings?.activeVoiceId;
        const profile =
          voiceProfilesRef.current.find((v) => v.id === voiceId) ??
          DEFAULT_VOICE_PROFILES.american_male;
        const preparedAudio = audioPlayer.prepareSpeech({
          text: cleanChunk,
          voiceProfile: profile,
          fishAudioModel: currentSettings?.fishAudioModel,
          speed: currentSettings?.speechSpeed ?? 1,
          volume: currentSettings?.masterVolume ?? 1,
          cardboardEqEnabled: currentSettings?.cardboardEqEnabled ?? false,
        });
        speechQueue = speechQueue.then(async () => {
          await speakResponse(
            cleanChunk,
            voiceId,
            currentSettings ?? undefined,
            latestMetrics,
            preparedAudio
          );
        });
      };
      const drainSpeechBuffer = (final = false) => {
        const sentencePattern = /^([\s\S]*?[.!?](?:["')\]]*)\s+)/;
        while (true) {
          const match = speechBuffer.match(sentencePattern);
          if (!match) break;
          const sentence = match[1].trim();
          speechBuffer = speechBuffer.slice(match[1].length);
          speechBatch = speechBatch ? `${speechBatch} ${sentence}` : sentence;
          speechBatchSentences += 1;

          // Dispatch the first complete sentence immediately so short replies do not
          // wait for the final SSE event or local message persistence.
          // Keep time-to-first-audio low, then combine later sentences into
          // larger clips. One Fish Audio request per sentence is too expensive
          // and can leave silence when the next synthesis takes longer to finish.
          if (
            !firstSpeechChunkDispatched ||
            speechBatchSentences >= 2 ||
            speechBatch.length >= 240
          ) {
            queueSpeechChunk(speechBatch);
            firstSpeechChunkDispatched = true;
            speechBatch = '';
            speechBatchSentences = 0;
          }
        }

        if (final) {
          const remaining = [speechBatch, speechBuffer.trim()]
            .filter(Boolean)
            .join(' ');
          if (remaining) queueSpeechChunk(remaining);
          speechBatch = '';
          speechBatchSentences = 0;
          speechBuffer = '';
        }
      };

      try {
        const activeProviderCfg = aiProvidersRef.current.find(
          (p) => p.provider === latestSettings?.activeAiProvider
        );

        const res = await fetch('/api/chat/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            conversationId: convId,
            userText: text,
            settings: latestSettings,
            voiceProfiles: voiceProfilesRef.current,
            memories: memoriesRef.current,
            recentMessages: priorMessages,
            conversationSummary: currentConv?.summary ?? '',
            aiConfig: activeProviderCfg
              ? {
                  model: activeProviderCfg.model,
                  timeoutMs: activeProviderCfg.timeoutMs,
                  streaming: activeProviderCfg.streaming,
                  temperature: activeProviderCfg.temperature,
                  maxTokens: activeProviderCfg.maxTokens,
                }
              : undefined,
          }),
        });

        if (!res.ok || !res.body) {
          throw new Error(`Chat request failed (${res.status})`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let currentEvent = 'message';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            if (line.startsWith('event:')) {
              currentEvent = line.slice(6).trim();
              continue;
            }
            if (!line.startsWith('data:')) continue;
            const rawPayload = line.slice(5).trim();
            if (!rawPayload) continue;

            const payload = JSON.parse(rawPayload) as Record<string, unknown>;

            if (currentEvent === 'meta') {
              const patch = (payload.settingsPatch ?? {}) as Partial<AppSettings>;
              if (Object.keys(patch).length > 0) {
                void updateLocalAppSettings(currentUser.uid, patch);
              }
              if (payload.settings) {
                latestSettings = payload.settings as AppSettings;
                setSettings(latestSettings);
              }
              if (typeof payload.summaryUpdate === 'string') {
                pendingSummaryUpdate = payload.summaryUpdate;
              }
              const memOps = payload.memoryOperations as
                | Array<{
                    action: 'create' | 'update';
                    existingId?: string;
                    category: MemoryCategory;
                    content: string;
                    importance: number;
                  }>
                | undefined;
              if (Array.isArray(memOps) && memOps.length > 0) {
                for (const op of memOps) {
                  if (op.action === 'create') {
                    void createLocalMemory(currentUser.uid, {
                      category: op.category,
                      content: op.content,
                      importance: op.importance,
                      sourceConversationId: convId,
                    });
                  } else if (op.action === 'update' && op.existingId) {
                    void updateLocalMemory(currentUser.uid, op.existingId, {
                      content: op.content,
                      importance: op.importance,
                    });
                  }
                }
              }
            } else if (currentEvent === 'timing') {
              latestMetrics = {
                ...latestMetrics,
                aiFirstTokenMs: payload.aiFirstTokenMs as number,
              };
              setPipelineMetrics(latestMetrics);
            } else if (currentEvent === 'token') {
              const delta = (payload.delta as string) || '';
              queueStreamingText(delta);
              speechBuffer += delta;
              drainSpeechBuffer(false);
            } else if (currentEvent === 'error') {
              discardPendingStreamingText();
              streamingSpeechRef.current = false;
              audioPlayer.stop();
              const msg = (payload.message as string) || 'AI error occurred.';
              setLastError(msg);
              setStreamingReply('');
              setLoopState(handsFreeRef.current ? 'listening' : 'idle');
              if (handsFreeRef.current) {
                sttRef.current?.resumeAfterPlayback();
              }
              void addLocalErrorLog(currentUser.uid, 'ai', 'error', msg);
            } else if (currentEvent === 'done') {
              flushStreamingText();
              const assistantContent = (payload.assistantContent as string) || '';
              const spokenContent =
                (payload.spokenContent as string) || assistantContent;
              const personalityUsed = payload.personalityUsed as ActivePersonality | undefined;
              const voiceUsed = payload.voiceUsed as VoiceProfileId | undefined;
              const latencyMs = (payload.latencyMs as number) ?? undefined;

              if (payload.settings) {
                latestSettings = payload.settings as AppSettings;
                setSettings(latestSettings);
              }

              latestMetrics = {
                ...latestMetrics,
                totalResponseMs: latencyMs,
                aiFirstTokenMs:
                  (payload.aiFirstTokenMs as number) ?? latestMetrics.aiFirstTokenMs,
              };
              setPipelineMetrics(latestMetrics);
              setStreamingReply('');

              if (assistantContent.trim()) {
                await addLocalMessage(currentUser.uid, {
                  conversationId: convId,
                  role: 'assistant',
                  content: assistantContent,
                  spokenContent,
                  personalityUsed: personalityUsed ?? null,
                  voiceUsed: voiceUsed ?? null,
                  latencyMs: latencyMs ?? null,
                  summaryUpdate: pendingSummaryUpdate,
                });
              }

              const action = (payload as { action?: { commandType?: string } }).action;
              if (action?.commandType === 'stop_speaking') {
                streamingSpeechRef.current = false;
                audioPlayer.stop();
                setLoopState(handsFreeRef.current ? 'listening' : 'idle');
                if (handsFreeRef.current) sttRef.current?.resumeAfterPlayback();
              } else {
                drainSpeechBuffer(true);
                // The first sentence has already been sent to Fish Audio while
                // the AI was generating. Wait only for queued audio playback.
                if (!speechChunkQueued && spokenContent.trim()) {
                  queueSpeechChunk(spokenContent);
                }
                await speechQueue;
                streamingSpeechRef.current = false;
                if (handsFreeRef.current) {
                  setLoopState('listening');
                  sttRef.current?.resumeAfterPlayback();
                } else {
                  setLoopState('idle');
                }
              }
            }
          }
        }
      } catch (err) {
        discardPendingStreamingText();
        streamingSpeechRef.current = false;
        const msg =
          err instanceof Error ? err.message : 'Unable to reach ARSEAR server.';
        setLastError(msg);
        setStreamingReply('');
        setLoopState(handsFreeRef.current ? 'listening' : 'idle');
        if (handsFreeRef.current) {
          sttRef.current?.resumeAfterPlayback();
        }
        void addLocalErrorLog(currentUser.uid, 'network', 'error', msg);
      }
    },
    [speakResponse]
  );

  // Initialize Groq Whisper recording controller once
  useEffect(() => {
    const controller = new GroqWhisperController({
      onInterim: (txt) => setInterimTranscript(txt),
      onFinal: (txt, endedAt) => {
        setInterimTranscript('');
        sttRef.current?.suspendForPlayback();
        void handleSendMessage(txt, endedAt);
      },
      onListeningChange: (listening) => {
        if (listening) {
          setLoopState('listening');
        } else if (!audioPlayer.isSpeaking()) {
          setLoopState((prev) => (prev === 'processing' ? 'processing' : 'idle'));
        }
      },
      onError: (code, msg) => {
        setLastError(msg);
        if (
          code === 'MIC_PERMISSION_DENIED' ||
          code === 'MIC_UNAVAILABLE' ||
          code === 'STT_UNSUPPORTED' ||
          code === 'STT_CONFIG_MISSING'
        ) {
          setHandsFreeActive(false);
          setLoopState('idle');
        }
        if (userRef.current) {
          void addLocalErrorLog(userRef.current.uid, 'stt', 'error', msg);
        }
      },
    });
    sttRef.current = controller;

    return () => {
      controller.stop();
      audioPlayer.stop();
    };
  }, [handleSendMessage]);

  useEffect(() => {
    if (settings?.sttLanguage) {
      sttRef.current?.setLanguage(settings.sttLanguage);
    }
  }, [settings?.sttLanguage]);

  const handleToggleListening = async () => {
    if (handsFreeActive) {
      setHandsFreeActive(false);
      sttRef.current?.stop();
      setLoopState('idle');
      return;
    }

    audioPlayer.stop();

    // Request microphone capture directly from the microphone button's tap handler.
    // Android Chrome may reject microphone activation after an awaited
    // audio-unlock or getUserMedia permission operation.
    const startPromise = sttRef.current?.start(true);
    void audioPlayer.unlockAudio();

    const ok = await startPromise;
    if (ok) {
      setHandsFreeActive(true);
      setLoopState('listening');
      void inspectAudioHardware().then(setHardwareSummary);
    }
  };

  const handleStopSpeaking = () => {
    audioPlayer.stop();
    if (handsFreeActive) {
      setLoopState('listening');
      sttRef.current?.resumeAfterPlayback();
    } else {
      setLoopState('idle');
    }
  };

  const handleReplayLast = async () => {
    await audioPlayer.unlockAudio();
    const replayed = await audioPlayer.replayLast();
    if (!replayed) {
      const lastAssistant = [...messages]
        .reverse()
        .find((m) => m.role === 'assistant');
      if (lastAssistant) {
        await speakResponse(lastAssistant.spokenContent || lastAssistant.content);
      }
    }
  };

  const handleUpdateSettings = async (patch: Partial<AppSettings>) => {
    if (!user) return;
    if (patch.masterVolume !== undefined) {
      audioPlayer.updateLiveVolume(patch.masterVolume);
    }
    await updateLocalAppSettings(user.uid, patch);
  };

  const handleSelectVoice = async (voiceId: VoiceProfileId) => {
    if (!settings) return;
    await handleUpdateSettings({
      previousVoiceId: settings.activeVoiceId,
      activeVoiceId: voiceId,
    });
  };

  const handlePreviewVoice = async (
    voiceId: VoiceProfileId,
    testSentence?: string
  ) => {
    await audioPlayer.unlockAudio();
    const profile =
      voiceProfiles.find((v) => v.id === voiceId) ??
      DEFAULT_VOICE_PROFILES.american_male;
    const phrase =
      testSentence?.trim() ||
      `Hello! I am ARSEAR speaking with the ${profile.label} voice.`;
    await speakResponse(phrase, voiceId);
  };

  const handleTestAllVoices = async () => {
    await audioPlayer.unlockAudio();
    for (const v of voiceProfiles) {
      await speakResponse(`Testing ${v.label} on ARSEAR.`, v.id);
    }
  };

  const handleUpdateVoiceProfile = async (
    id: VoiceProfileId,
    patch: Partial<VoiceProfile>
  ) => {
    if (!user) return;
    await updateLocalVoiceProfile(user.uid, id, patch);
  };

  const handleResetVoicesToDefaults = async () => {
    if (!user) return;
    await Promise.all(
      Object.values(DEFAULT_VOICE_PROFILES).map((v) =>
        updateLocalVoiceProfile(user.uid, v.id, {
          fishAudioReferenceId: v.fishAudioReferenceId,
          fishAudioModelTitle: v.fishAudioModelTitle,
        })
      )
    );
  };

  const handleSaveFishApiKey = async (apiKey: string) => {
    const res = await fetch('/api/tts/fish/key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey }),
    });
    const data = await res.json().catch(() => ({})) as { fishAudioConfigured?: boolean; error?: string };
    if (!res.ok) throw new Error(data.error || 'Unable to save the Fish Audio key.');
    setFishAudioConfigured(Boolean(data.fishAudioConfigured));
  };

  const handleSaveGroqApiKey = async (apiKey: string) => {
    const res = await fetch('/api/stt/groq/key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey }),
    });
    const data = await res.json().catch(() => ({})) as { groqConfigured?: boolean; error?: string };
    if (!res.ok) throw new Error(data.error || 'Unable to save the Groq API key.');
    setGroqConfigured(Boolean(data.groqConfigured));
  };

  const handleCreateConversation = async () => {
    if (!user) return;
    const id = await createLocalConversation(user.uid, 'New Conversation');
    setActiveConversationId(id);
  };

  const handleSelectConversation = async (id: string) => {
    setActiveConversationId(id);
  };

  const handleDeleteConversation = async (id: string) => {
    if (!user) return;
    await deleteLocalConversation(user.uid, id);
  };

  const handleAddMemory = async (category: MemoryCategory, content: string) => {
    if (!user) return;
    await createLocalMemory(user.uid, {
      category,
      content,
      importance: 0.85,
      sourceConversationId: activeConversationId || null,
    });
  };

  const handleUpdateMemory = async (
    id: string,
    category: MemoryCategory,
    content: string
  ) => {
    if (!user) return;
    await updateLocalMemory(user.uid, id, { category, content });
  };

  const handleDeleteMemory = async (id: string) => {
    if (!user) return;
    await deleteLocalMemory(user.uid, id);
  };

  const handleClearAllMemories = async () => {
    if (!user) return;
    await clearAllLocalMemories(user.uid);
  };

  const handleUpdateProvider = async (
    provider: AIProviderId,
    patch: Partial<AIProviderConfig & { apiKey?: string }>
  ) => {
    if (!user) return;
    const { apiKey, ...configPatch } = patch;
    if (apiKey !== undefined && apiKey.trim()) {
      const res = await fetch('/api/ai/providers/' + provider + '/key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey }),
      });
      const data = await res.json().catch(() => ({})) as {
        aiKeySummaries?: ServerStatusPayload['aiKeySummaries'];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Unable to save NVIDIA API key.');
      if (data.aiKeySummaries) setAiKeySummaries(data.aiKeySummaries);
    }
    if (Object.keys(configPatch).length > 0) {
      await updateLocalAIConfig(user.uid, provider, configPatch);
    }
  };

  const handleTestProvider = async (provider: AIProviderId) => {
    const cfg = aiProviders.find((p) => p.provider === provider);
    const res = await fetch('/api/ai/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider,
        providerConfig: cfg
          ? {
              model: cfg.model,
              timeoutMs: cfg.timeoutMs,
              streaming: cfg.streaming,
              temperature: cfg.temperature,
              maxTokens: cfg.maxTokens,
            }
          : undefined,
      }),
    });
    return (await res.json()) as {
      ok: boolean;
      latencyMs: number;
      message: string;
    };
  };

  const handleClearLogs = async () => {
    if (!user) return;
    await clearLocalErrorLogs(user.uid);
  };

  const ambientBackdrop = (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden"
    >
      <div
        className="absolute -left-24 -top-24 h-[420px] w-[420px] rounded-full opacity-60 blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(34, 211, 238, 0.16) 0%, rgba(14, 165, 233, 0.04) 55%, transparent 75%)',
        }}
      />
      <div
        className="absolute -bottom-28 -right-24 h-[460px] w-[460px] rounded-full opacity-55 blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(56, 189, 248, 0.14) 0%, rgba(99, 102, 241, 0.06) 55%, transparent 75%)',
        }}
      />
    </div>
  );

  if (!appReady) {
    return (
      <div className="relative flex min-h-screen items-center justify-center bg-[#070B12] text-sm text-slate-300">
        {ambientBackdrop}
        <span className="relative z-10">Initializing ARSEAR local workspace...</span>
      </div>
    );
  }

  if (!localWorkspaceReady || !settings) {
    return (
      <div className="relative flex min-h-screen items-center justify-center bg-[#070B12] text-sm text-slate-300">
        {ambientBackdrop}
        <span className="relative z-10">Loading conversations, memories, and settings from this device...</span>
      </div>
    );
  }

  const mobileDockTabs: Array<{
    id: 'companion' | 'voices' | 'memory' | 'ai';
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'companion', label: 'Voice', icon: Mic },
    { id: 'voices', label: 'Voices', icon: AudioLines },
    { id: 'memory', label: 'Memory', icon: BookOpen },
    { id: 'ai', label: 'AI Brain', icon: Brain },
  ];

  const isQuickTabActive =
    quickHubOpen || activeTab === 'personality' || activeTab === 'diagnostics';

  return (
    <div className="relative min-h-screen bg-[#070B12] text-slate-100 pb-20 md:pb-10">
      {ambientBackdrop}

      {/* Three-Zone Frosted-Glass Top Bar (52px) */}
      <header className="glass-dock sticky top-0 z-30 border-b">
        <div className="mx-auto flex h-[52px] max-w-7xl items-center justify-between gap-8 px-4 sm:px-6">
          <a
            href="#companion"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('companion');
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
          >
            ARSEAR
          </a>

          <nav
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    active ? 'text-cyan-300' : 'hover:text-slate-100'
                  }`}
                >
                  {item.label}
                  {active && (
                    <motion.span
                      layoutId="desktop-nav-underline"
                      transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                      className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-cyan-400"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center justify-end gap-2 shrink-0">
            <PWAInstallButton />
            <span className="hidden sm:inline-flex items-center rounded-full border border-cyan-300/20 bg-cyan-300/10 px-3 py-1.5 text-[10px] font-semibold tracking-[0.16em] text-cyan-200">LOCAL MODE</span>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="relative z-10 mx-auto max-w-7xl px-3.5 py-4 sm:px-6 sm:py-6">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            {activeTab === 'companion' && (
              <CompanionView
                settings={settings}
                activeVoice={activeVoice}
                voiceProfiles={voiceProfiles}
                conversations={conversations}
                activeConversationId={activeConversationId}
                messages={messages}
                streamingReply={streamingReply}
                loopState={loopState}
                interimTranscript={interimTranscript}
                lastTtsEngine={lastTtsEngine}
                bluetoothLikelyConnected={hardwareSummary.bluetoothLikelyConnected}
                micPermission={hardwareSummary.permissionState}
                pipelineMetrics={pipelineMetrics}
                lastError={lastError}
                onToggleListening={() => void handleToggleListening()}
                onStopSpeaking={handleStopSpeaking}
                onReplayLast={() => void handleReplayLast()}
                onSendMessage={(txt) => void handleSendMessage(txt)}
                onSelectVoice={(id) => void handleSelectVoice(id)}
                onUpdateSettings={(patch) => void handleUpdateSettings(patch)}
                onSelectConversation={(id) => void handleSelectConversation(id)}
                onCreateConversation={() => void handleCreateConversation()}
                onDeleteConversation={(id) => void handleDeleteConversation(id)}
                onDismissError={() => setLastError(null)}
                onOpenQuickHub={() => setQuickHubOpen(true)}
              />
            )}

            {activeTab === 'voices' && (
              <VoiceStudioView
                settings={settings}
                voiceProfiles={voiceProfiles}
                fishAudioConfigured={fishAudioConfigured}
                onSelectVoice={(id) => void handleSelectVoice(id)}
                onPreviewVoice={(id, text) => void handlePreviewVoice(id, text)}
                onTestAllVoices={() => void handleTestAllVoices()}
                onStopPlayback={handleStopSpeaking}
                onReplayLast={() => void handleReplayLast()}
                onUpdateSettings={(patch) => void handleUpdateSettings(patch)}
                onUpdateVoiceProfile={(id, patch) =>
                  void handleUpdateVoiceProfile(id, patch)
                }
                onResetVoicesToDefaults={handleResetVoicesToDefaults}
                onSaveFishApiKey={handleSaveFishApiKey}
              />
            )}

            {activeTab === 'memory' && (
              <MemoryView
                memories={memories}
                automaticMemoryEnabled={settings.automaticMemoryEnabled}
                                onToggleAutoMemory={(enabled) =>
                  void handleUpdateSettings({ automaticMemoryEnabled: enabled })
                }
                onAddMemory={handleAddMemory}
                onUpdateMemory={handleUpdateMemory}
                onDeleteMemory={handleDeleteMemory}
                onClearAllMemories={handleClearAllMemories}
              />
            )}

            {activeTab === 'ai' && (
              <AISettingsView
                settings={settings}
                aiProviders={aiProviders}
                modelCatalog={modelCatalog}
                groqConfigured={groqConfigured}
                fishAudioConfigured={fishAudioConfigured}
                onUpdateSettings={handleUpdateSettings}
                onUpdateProvider={handleUpdateProvider}
                onTestProvider={handleTestProvider}
                onSaveGroqApiKey={handleSaveGroqApiKey}
                onSaveFishApiKey={handleSaveFishApiKey}
              />
            )}

            {activeTab === 'personality' && (
              <PersonalityView
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
              />
            )}

            {activeTab === 'diagnostics' && (
              <DiagnosticsView
                settings={settings}
                activeVoice={activeVoice}
                aiProviders={aiProviders}
                fishAudioConfigured={fishAudioConfigured}
                groqConfigured={groqConfigured}
                                errorLogs={errorLogs}
                onRefreshHardware={setHardwareSummary}
                onRunSpeakerTone={async () => {
                  await audioPlayer.unlockAudio();
                  await audioPlayer.playDiagnosticTone();
                }}
                onTestVoicePhrase={() =>
                  void handlePreviewVoice(
                    settings.activeVoiceId,
                    `Diagnostic check complete. ARSEAR is speaking with ${activeVoice.label}.`
                  )
                }
                onClearLogs={handleClearLogs}
                onUpdateSettings={handleUpdateSettings}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Mobile Bottom Thumb-Zone Dock (58px + safe area) */}
      <nav
        aria-label="Mobile navigation"
        className="glass-dock fixed bottom-0 left-0 right-0 z-40 grid h-[58px] grid-cols-5 border-t pb-safe md:hidden"
      >
        {mobileDockTabs.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setQuickHubOpen(false);
                setActiveTab(item.id);
              }}
              className={`pressable relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                active ? 'text-cyan-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setQuickHubOpen(true)}
          aria-expanded={quickHubOpen}
          className={`pressable flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
            isQuickTabActive ? 'text-cyan-300' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <LayoutGrid className="h-4 w-4" aria-hidden="true" />
          <span className="truncate">Quick</span>
        </button>
      </nav>

      {/* Thumb-Zone Quick Reach Hub (One-Tap Voices, Personality, Audio & More Sections) */}
      <GlassBottomSheet
        open={quickHubOpen}
        onClose={() => setQuickHubOpen(false)}
        title="Quick Reach Hub"
        subtitle="Switch voice, personality, audio tuning, or jump anywhere"
      >
        <div className="space-y-5">
          {/* Quick Voice Picker */}
          <div>
            <span className="block text-xs font-medium text-slate-300">
              Active Speaking Voice (Fish Audio)
            </span>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {voiceProfiles.map((v) => {
                const selected = settings.activeVoiceId === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => void handleSelectVoice(v.id)}
                    className={`pressable flex min-h-[52px] flex-col items-start justify-center rounded-2xl px-3.5 py-2 text-left ${
                      selected
                        ? 'glass-panel-active text-cyan-100'
                        : 'glass-surface text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <span className="flex w-full items-center justify-between gap-1 text-xs font-semibold">
                      <span className="truncate">{v.label}</span>
                      {selected && <Check className="h-3.5 w-3.5 shrink-0 text-cyan-300" />}
                    </span>
                    <span className="mt-0.5 w-full truncate text-[11px] text-slate-400">
                      {v.fishAudioModelTitle || v.accent}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Personality Switcher */}
          <div>
            <span className="block text-xs font-medium text-slate-300">
              Personality Mode
            </span>
            <div className="glass-surface mt-2 grid grid-cols-3 gap-1 rounded-2xl p-1">
              {(['auto', 'friend', 'scientist'] as const).map((mode) => {
                const active = settings.personalityMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() =>
                      void handleUpdateSettings({
                        personalityMode: mode,
                        activePersonality:
                          mode === 'auto' ? settings.activePersonality : mode,
                      })
                    }
                    className={`pressable min-h-[44px] rounded-xl px-3 py-2 text-xs font-semibold capitalize ${
                      active
                        ? 'bg-cyan-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {mode}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Volume & Speed */}
          <div className="grid grid-cols-2 gap-3">
            <div className="glass-surface rounded-2xl p-3.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="hub-vol" className="text-slate-300">Volume</label>
                <span className="font-mono tabular-nums text-cyan-300">
                  {Math.round(settings.masterVolume * 100)}%
                </span>
              </div>
              <input
                id="hub-vol"
                type="range"
                min={0.15}
                max={1.0}
                step={0.05}
                value={settings.masterVolume}
                onChange={(e) =>
                  void handleUpdateSettings({ masterVolume: parseFloat(e.target.value) })
                }
                className="mt-2.5 h-2 w-full accent-cyan-400"
              />
            </div>

            <div className="glass-surface rounded-2xl p-3.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="hub-spd" className="text-slate-300">Speed</label>
                <span className="font-mono tabular-nums text-cyan-300">
                  {settings.speechSpeed.toFixed(1)}x
                </span>
              </div>
              <input
                id="hub-spd"
                type="range"
                min={0.7}
                max={1.45}
                step={0.05}
                value={settings.speechSpeed}
                onChange={(e) =>
                  void handleUpdateSettings({ speechSpeed: parseFloat(e.target.value) })
                }
                className="mt-2.5 h-2 w-full accent-cyan-400"
              />
            </div>
          </div>

          {/* Direct Navigation to Secondary Tools */}
          <div>
            <span className="block text-xs font-medium text-slate-300">
              All Tools &amp; Diagnostics
            </span>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('personality');
                  setQuickHubOpen(false);
                }}
                className={`pressable flex min-h-[48px] items-center gap-2.5 rounded-2xl px-3.5 py-2 text-xs font-medium ${
                  activeTab === 'personality'
                    ? 'glass-panel-active text-cyan-100'
                    : 'glass-surface text-slate-200 hover:bg-white/10'
                }`}
              >
                <Sliders className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                <span>Personality</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('diagnostics');
                  setQuickHubOpen(false);
                }}
                className={`pressable flex min-h-[48px] items-center gap-2.5 rounded-2xl px-3.5 py-2 text-xs font-medium ${
                  activeTab === 'diagnostics'
                    ? 'glass-panel-active text-cyan-100'
                    : 'glass-surface text-slate-200 hover:bg-white/10'
                }`}
              >
                <Activity className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                <span>Diagnostics</span>
              </button>
            </div>
          </div>
        </div>
      </GlassBottomSheet>

      <OfflineIndicator />
    </div>
  );
}
