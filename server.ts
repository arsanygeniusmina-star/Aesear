import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  PROVIDER_MODELS,
  streamAIResponse,
  testAIProviderConnection,
} from './src/server/aiService.ts';
import {
  hasFishAudioApiKey,
  listFishAudioVoices,
  synthesizeWithFishAudio,
} from './src/server/ttsService.ts';
import { transcribeWithGroq } from './src/server/groqService.ts';
import { verifyFirebaseIdToken } from './src/server/requestAuth.ts';
import {
  getDefaultPreferredProvider,
  getEffectiveAIKey,
  getServerAIKeySummaries,
  setServerSecret,
  hasGroqApiKey,
} from './src/server/secretStore.ts';
import { buildSystemPrompt, ARSEAR_DEFAULT_CREATION_DATE } from './src/core/identity.ts';
import { classifyPersonalityIntent } from './src/core/personality.ts';
import {
  DEFAULT_VOICE_PROFILES,
  parseSpokenCommand,
  VOICE_ORDER,
} from './src/core/commands.ts';
import { sanitizeForSpeech } from './src/core/speechSanitizer.ts';
import {
  buildConversationSummary,
  evaluateDeduplication,
  extractCandidateMemories,
  retrieveRelevantMemories,
} from './src/core/memoryPipeline.ts';
import type {
  AIProviderConfig,
  AIProviderId,
  AppSettings,
  MemoryCategory,
  MemoryRecord,
  MessageRecord,
  VoiceProfile,
  VoiceProfileId,
} from './src/core/types.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function getFallbackSettings(): AppSettings {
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
    activeAiProvider: getDefaultPreferredProvider(),
    fishAudioModel: 's2.1-pro-free',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '7mb' }));

  const requireAuthenticatedUser = async (
    req: { headers: { authorization?: string | string[] } },
    res: { status: (code: number) => { json: (body: unknown) => unknown } }
  ): Promise<boolean> => {
    const uid = await verifyFirebaseIdToken(req.headers.authorization);
    if (!uid) {
      res.status(401).json({ error: 'An active ARSEAR guest session is required.', code: 'AUTH_REQUIRED' });
      return false;
    }
    return true;
  };

  // Server Health & Non-Secret Capabilities (User data lives in Firebase Firestore)
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      uptimeSec: Math.round(process.uptime()),
      dbBackend: 'firebase_firestore',
      fishAudioConfigured: hasFishAudioApiKey(),
      groqConfigured: hasGroqApiKey(),
      defaultProvider: getDefaultPreferredProvider(),
    });
  });

  app.get('/api/server/status', async (req, res) => {
    if (!(await requireAuthenticatedUser(req, res))) return;
    res.json({
      dbBackend: 'firebase_firestore',
      fishAudioConfigured: hasFishAudioApiKey(),
      aiKeySummaries: getServerAIKeySummaries(),
      defaultProvider: getDefaultPreferredProvider(),
      modelCatalog: PROVIDER_MODELS,
    });
  });

  // Server-Side Secret Configuration (Keys stay on server only; never stored in Firestore)
  app.post('/api/tts/fish/key', async (req, res) => {
    if (!(await requireAuthenticatedUser(req, res))) return;
    const { apiKey } = req.body as { apiKey?: string };
    if (typeof apiKey !== 'string') {
      res.status(400).json({ error: 'apiKey must be a string' });
      return;
    }
    setServerSecret('fish_audio_api_key', apiKey);
    res.json({ fishAudioConfigured: hasFishAudioApiKey() });
  });

  app.post('/api/ai/providers/:provider/key', async (req, res) => {
    if (!(await requireAuthenticatedUser(req, res))) return;
    if (req.params.provider !== 'nvidia') {
      res.status(404).json({ error: 'NVIDIA NIM is the only supported AI brain.' });
      return;
    }
    const { apiKey } = req.body as { apiKey?: string };
    if (typeof apiKey !== 'string' || !apiKey.trim()) {
      res.status(400).json({ error: 'A non-empty NVIDIA API key is required.' });
      return;
    }
    setServerSecret('nvidia', apiKey);
    res.json({ aiKeySummaries: getServerAIKeySummaries() });
  });

  app.post('/api/stt/groq/key', async (req, res) => {
    if (!(await requireAuthenticatedUser(req, res))) return;
    const { apiKey } = req.body as { apiKey?: string };
    if (typeof apiKey !== 'string' || !apiKey.trim()) {
      res.status(400).json({ error: 'A non-empty Groq API key is required.' });
      return;
    }
    setServerSecret('groq', apiKey);
    res.json({ groqConfigured: hasGroqApiKey() });
  });

  app.post('/api/stt/groq', async (req, res) => {
    if (!(await requireAuthenticatedUser(req, res))) return;
    const body = req.body as {
      audio?: string; mimeType?: string; fileName?: string; language?: string; prompt?: string; model?: string;
    };
    if (!hasGroqApiKey()) {
      res.status(503).json({ code: 'STT_CONFIG_MISSING', error: 'GROQ_API_KEY is not configured.' });
      return;
    }
    if (!body.audio || typeof body.audio !== 'string') {
      res.status(400).json({ code: 'AUDIO_REQUIRED', error: 'Audio is required.' });
      return;
    }
    try {
      res.json(await transcribeWithGroq({
        audioBase64: body.audio,
        mimeType: body.mimeType,
        fileName: body.fileName,
        language: body.language,
        prompt: body.prompt,
        model: body.model,
      }));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Groq Whisper transcription failed.';
      res.status(502).json({ code: 'STT_TRANSCRIPTION_FAILED', error: message });
    }
  });

  // Fish Audio Live Voice Catalog
  app.get('/api/tts/fish/voices', async (req, res) => {
    if (!(await requireAuthenticatedUser(req, res))) return;
    const query = typeof req.query.q === 'string' ? req.query.q : '';
    const language = typeof req.query.language === 'string' ? req.query.language : 'en';
    const result = await listFishAudioVoices({ query, language, pageSize: 20 });
    res.json(result);
  });

  // Fish Audio TTS Synthesis
  app.post('/api/tts/synthesize', async (req, res) => {
    if (!(await requireAuthenticatedUser(req, res))) return;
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
        fallbackAvailable: false,
      });
    }
  });

  // AI Provider Connection Test
  app.post('/api/ai/test', async (req, res) => {
    if (!(await requireAuthenticatedUser(req, res))) return;
    const { providerConfig } = req.body as {
      providerConfig?: Partial<AIProviderConfig>;
    };
    const result = await testAIProviderConnection('nvidia', providerConfig);
    res.status(result.ok ? 200 : 502).json(result);
  });

  // Future Hardware Expansion Hook (e.g., ESP32 / Serial / Servo bridge)
  app.post('/api/hardware/hook', async (req, res) => {
    if (!(await requireAuthenticatedUser(req, res))) return;
    const { event, payload } = req.body as { event?: string; payload?: unknown };
    res.json({
      accepted: true,
      note: 'Hardware controller bridge ready for external microcontroller integration.',
      event: event || 'ping',
      receivedAt: new Date().toISOString(),
      hasPayload: Boolean(payload),
    });
  });

  // Stateless Streaming Voice/Text Pipeline (Firestore holds all user data client-side)
  app.post('/api/chat/stream', async (req, res) => {
    if (!(await requireAuthenticatedUser(req, res))) return;
    const {
      conversationId,
      userText,
      settings: rawSettings,
      voiceProfiles: rawVoices,
      memories: rawMemories,
      recentMessages: rawMessages,
      conversationSummary: rawSummary,
      aiConfig,
    } = req.body as {
      conversationId?: string;
      userText?: string;
      settings?: Partial<AppSettings>;
      voiceProfiles?: VoiceProfile[];
      memories?: MemoryRecord[];
      recentMessages?: MessageRecord[];
      conversationSummary?: string;
      aiConfig?: Partial<AIProviderConfig>;
    };

    if (!conversationId || !userText || !userText.trim()) {
      res.status(400).json({ error: 'conversationId and userText are required.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const sendEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const requestStart = Date.now();
    const cleanInput = userText.trim();
    const settings: AppSettings = { ...getFallbackSettings(), ...(rawSettings ?? {}) };
    const voiceList: VoiceProfile[] =
      Array.isArray(rawVoices) && rawVoices.length > 0
        ? rawVoices
        : Object.values(DEFAULT_VOICE_PROFILES);
    const getVoice = (id: VoiceProfileId): VoiceProfile =>
      voiceList.find((v) => v.id === id) ?? DEFAULT_VOICE_PROFILES[id] ?? DEFAULT_VOICE_PROFILES.american_male;

    const existingMemories: MemoryRecord[] = Array.isArray(rawMemories) ? rawMemories : [];
    const existingMessages: MessageRecord[] = Array.isArray(rawMessages) ? rawMessages : [];

    // 1. Check dedicated spoken instruction / command parser first
    const command = parseSpokenCommand(cleanInput);

    if (command && command.type !== 'conversation_followup') {
      let settingsPatch: Partial<AppSettings> = {};
      let replyText = '';
      let actionMeta: Record<string, unknown> = { commandType: command.type };

      if (command.type === 'switch_voice') {
        const targetProfile = getVoice(command.voiceId);
        settingsPatch = {
          previousVoiceId: settings.activeVoiceId,
          activeVoiceId: command.voiceId,
        };
        replyText = `Certainly! I've changed my voice to ${targetProfile.label}.`;
        actionMeta = { ...actionMeta, voiceId: command.voiceId };
      } else if (command.type === 'previous_voice') {
        const prevProfile = getVoice(settings.previousVoiceId);
        settingsPatch = {
          previousVoiceId: settings.activeVoiceId,
          activeVoiceId: settings.previousVoiceId,
        };
        replyText = `I've returned to my previous voice, ${prevProfile.label}.`;
        actionMeta = { ...actionMeta, voiceId: settings.previousVoiceId };
      } else if (command.type === 'default_voice') {
        const defProfile = getVoice(settings.defaultVoiceId);
        settingsPatch = {
          previousVoiceId: settings.activeVoiceId,
          activeVoiceId: settings.defaultVoiceId,
        };
        replyText = `I've switched back to my default voice, ${defProfile.label}.`;
        actionMeta = { ...actionMeta, voiceId: settings.defaultVoiceId };
      } else if (command.type === 'ask_which_voice') {
        replyText =
          'Which of my four voices would you like? You can choose American male, British male, American female, or British female.';
      } else if (command.type === 'set_personality_mode') {
        const nextActive =
          command.mode === 'auto' ? settings.activePersonality : command.mode;
        settingsPatch = {
          personalityMode: command.mode,
          activePersonality: nextActive,
        };
        replyText = command.spokenConfirmation || `Switched to ${command.mode} mode.`;
        actionMeta = { ...actionMeta, personalityMode: command.mode, activePersonality: nextActive };
      } else if (command.type === 'stop_speaking') {
        replyText = 'Okay, stopping speech playback.';
      } else if (command.type === 'repeat_last') {
        const lastAssistant = [...existingMessages]
          .reverse()
          .find((m) => m.role === 'assistant');
        replyText = lastAssistant
          ? lastAssistant.spokenContent || sanitizeForSpeech(lastAssistant.content)
          : "I haven't said anything yet in this conversation.";
      } else if (command.type === 'adjust_speed') {
        const nextSpeed = Math.min(1.5, Math.max(0.7, Math.round((settings.speechSpeed + command.delta) * 10) / 10));
        settingsPatch = { speechSpeed: nextSpeed };
        replyText =
          command.delta < 0
            ? `Okay, I'll speak more slowly at ${nextSpeed.toFixed(1)}x speed.`
            : `Okay, I'll speak faster at ${nextSpeed.toFixed(1)}x speed.`;
      } else if (command.type === 'adjust_volume') {
        const nextVol = Math.min(1.0, Math.max(0.15, Math.round((settings.masterVolume + command.delta) * 100) / 100));
        settingsPatch = { masterVolume: nextVol };
        replyText =
          command.delta > 0
            ? `I've raised my volume to ${Math.round(nextVol * 100)} percent.`
            : `I've lowered my volume to ${Math.round(nextVol * 100)} percent.`;
      } else if (command.type === 'query_system') {
        if (command.query === 'current_voice') {
          const activeV = getVoice(settings.activeVoiceId);
          replyText = `My current voice is ${activeV.label}, with an ${activeV.accent} accent.`;
        } else if (command.query === 'current_personality') {
          replyText =
            settings.personalityMode === 'auto'
              ? `I'm in automatic mode, currently speaking as ${settings.activePersonality}.`
              : `I'm currently set to ${settings.personalityMode} mode.`;
        }
      }

      const nextSettings: AppSettings = { ...settings, ...settingsPatch };
      const spoken = sanitizeForSpeech(replyText);
      const latencyMs = Date.now() - requestStart;

      sendEvent('meta', {
        settingsPatch,
        settings: nextSettings,
        personalityUsed: nextSettings.activePersonality,
        voiceUsed: nextSettings.activeVoiceId,
        action: actionMeta,
      });
      sendEvent('token', { delta: replyText });
      sendEvent('done', {
        assistantContent: replyText,
        spokenContent: spoken,
        personalityUsed: nextSettings.activePersonality,
        voiceUsed: nextSettings.activeVoiceId,
        settings: nextSettings,
        settingsPatch,
        action: actionMeta,
        latencyMs,
        aiFirstTokenMs: latencyMs,
      });
      res.end();
      return;
    }

    // 2. Automatic Adaptive Memory extraction plan (client persists to Firestore)
    const memoryOperations: Array<{
      action: 'create' | 'update';
      existingId?: string;
      category: MemoryCategory;
      content: string;
      importance: number;
    }> = [];

    if (settings.automaticMemoryEnabled) {
      const candidates = extractCandidateMemories(cleanInput);
      for (const candidate of candidates) {
        const decision = evaluateDeduplication(candidate, existingMemories);
        if (decision.action === 'insert') {
          memoryOperations.push({
            action: 'create',
            category: candidate.category,
            content: candidate.content,
            importance: candidate.importance,
          });
        } else if (decision.action === 'update' && decision.existingId) {
          memoryOperations.push({
            action: 'update',
            existingId: decision.existingId,
            category: candidate.category,
            content: candidate.content,
            importance: candidate.importance,
          });
        }
      }
    }

    // 3. Personality Classification (Friend vs Scientist)
    const resolvedPersonality = classifyPersonalityIntent(
      cleanInput,
      settings.personalityMode,
      settings.activePersonality
    );
    const settingsPatch: Partial<AppSettings> =
      resolvedPersonality !== settings.activePersonality
        ? { activePersonality: resolvedPersonality }
        : {};
    const nextSettings: AppSettings = { ...settings, ...settingsPatch };

    // 4. Retrieve Relevant Long-Term Memories + Build Context Summary
    const relevantMemories = retrieveRelevantMemories(cleanInput, existingMemories, 6);
    const allWithCurrent: MessageRecord[] = [
      ...existingMessages,
      {
        id: 'current-turn',
        conversationId,
        role: 'user',
        content: cleanInput,
        createdAt: new Date().toISOString(),
      },
    ];
    const summary = buildConversationSummary(allWithCurrent) || rawSummary || '';

    const activeVoice = getVoice(nextSettings.activeVoiceId);
    const systemPrompt = buildSystemPrompt({
      personality: resolvedPersonality,
      activeVoice,
      creationDateIso: nextSettings.creationDate,
      memories: relevantMemories,
      conversationSummary: summary,
    });
    const recentHistory = allWithCurrent
      .slice(-8)
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      }));

    if (command?.type === 'conversation_followup') {
      const directiveMap: Record<string, string> = {
        explain_again: 'Please explain your previous answer again in a fresh way.',
        simpler: 'Please explain your previous answer in much simpler, everyday terms.',
        more_details: 'Please expand on your previous answer with more specific details.',
        continue: 'Please continue where you left off.',
        change_subject: 'Let us switch to a fresh topic. Ask me what I would like to talk about.',
      };
      const lastIndex = recentHistory.length - 1;
      if (lastIndex >= 0) {
        recentHistory[lastIndex] = {
          role: 'user',
          content: directiveMap[command.instruction] || cleanInput,
        };
      }
    }

    sendEvent('meta', {
      settingsPatch,
      settings: nextSettings,
      personalityUsed: resolvedPersonality,
      voiceUsed: nextSettings.activeVoiceId,
      retrievedMemoryCount: relevantMemories.length,
      memoryOperations,
      summaryUpdate: summary && summary !== rawSummary ? summary : undefined,
    });

    // 5. Check AI provider availability & stream response
    const activeProvider = 'nvidia' as const;
    const { apiKey } = getEffectiveAIKey('nvidia');

    if (!apiKey) {
      const errMsg = 'NVIDIA_API_KEY is missing. Add it to the server environment variables.';
      sendEvent('error', {
        code: 'AI_KEY_MISSING',
        message: errMsg,
        provider: activeProvider,
      });
      res.end();
      return;
    }

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    let fullReply = '';
    let firstTokenAt: number | undefined;

    try {
      await streamAIResponse({
        provider: activeProvider,
        providerConfig: aiConfig,
        systemPrompt,
        messages: recentHistory,
        signal: abortController.signal,
        callbacks: {
          onToken: (delta) => {
            if (!firstTokenAt) {
              firstTokenAt = Date.now();
              sendEvent('timing', { aiFirstTokenMs: firstTokenAt - requestStart });
            }
            fullReply += delta;
            sendEvent('token', { delta });
          },
          onDone: (finalText) => {
            const textToSave = finalText || fullReply;
            const spoken = sanitizeForSpeech(textToSave);
            const totalMs = Date.now() - requestStart;
            sendEvent('done', {
              assistantContent: textToSave,
              spokenContent: spoken,
              personalityUsed: resolvedPersonality,
              voiceUsed: nextSettings.activeVoiceId,
              settings: nextSettings,
              settingsPatch,
              latencyMs: totalMs,
              aiFirstTokenMs: firstTokenAt ? firstTokenAt - requestStart : totalMs,
            });
          },
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI provider stream failed';
      sendEvent('error', {
        code: 'AI_PROVIDER_ERROR',
        message: `The ${activeProvider} AI service could not respond: ${msg}`,
        provider: activeProvider,
      });
    } finally {
      res.end();
    }
  });

  const httpServer = http.createServer(app);
  const hmrDisabled = process.env.DISABLE_HMR === 'true';

  // Vite / Static Asset Serving
  if (!isProduction) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: !hmrDisabled,
        ws: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    if (hmrDisabled) {
      // Prevent Vite client from attempting WebSocket connection or crashing on hot.send when HMR is disabled
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const transformed = await vite.transformRequest('/@vite/client');
          if (!transformed) return next();
          const patched = transformed.code
            .replaceAll('await wsTransport.connect(handlers);', 'return;')
            .replaceAll(
              'ws.send(JSON.stringify(data));',
              'if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(data));'
            );
          res.setHeader('Cache-Control', 'no-cache');
          res.type('application/javascript').send(patched);
        } catch (err) {
          next(err);
        }
      });
    }
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output missing. Run npm run build first.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ARSEAR server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ARSEAR server:', err);
  process.exit(1);
});
