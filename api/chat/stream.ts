import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuthenticatedUser } from '../../src/server/requestAuth.ts';

export const config = { maxDuration: 60 };
import {
  streamAIResponse,
} from '../../src/server/aiService.ts';
import { buildSystemPrompt, ARSEAR_DEFAULT_CREATION_DATE } from '../../src/core/identity.ts';
import { classifyPersonalityIntent } from '../../src/core/personality.ts';
import {
  DEFAULT_VOICE_PROFILES,
  parseSpokenCommand,
  VOICE_ORDER,
} from '../../src/core/commands.ts';
import { sanitizeForSpeech } from '../../src/core/speechSanitizer.ts';
import {
  buildConversationSummary,
  evaluateDeduplication,
  extractCandidateMemories,
  retrieveRelevantMemories,
} from '../../src/core/memoryPipeline.ts';
import { getEffectiveAIKey, getDefaultPreferredProvider } from '../../src/server/secretStore.ts';
import type {
  AIProviderConfig,
  AIProviderId,
  AppSettings,
  MemoryCategory,
  MemoryRecord,
  MessageRecord,
  VoiceProfile,
  VoiceProfileId,
} from '../../src/core/types.ts';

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

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const authenticatedUid = await requireAuthenticatedUser(req.headers.authorization, res, {
    scope: 'chat',
    maxRequests: 24,
  });
  if (!authenticatedUid) return;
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

  if (typeof conversationId !== 'string' || !conversationId.trim() || conversationId.length > 160 || typeof userText !== 'string' || !userText.trim()) {
    res.status(400).json({ error: 'conversationId and userText are required.' });
    return;
  }

  if (userText.length > 8000) {
    res.status(413).json({ error: 'Message is too long. Keep each message under 8,000 characters.' });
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
      ? rawVoices.slice(0, 4)
      : Object.values(DEFAULT_VOICE_PROFILES);
  const getVoice = (id: VoiceProfileId): VoiceProfile =>
    voiceList.find((v) => v.id === id) ?? DEFAULT_VOICE_PROFILES[id] ?? DEFAULT_VOICE_PROFILES.american_male;

  const existingMemories: MemoryRecord[] = Array.isArray(rawMemories) ? rawMemories.slice(0, 40) : [];
  const existingMessages: MessageRecord[] = Array.isArray(rawMessages) ? rawMessages.slice(-24) : [];

  // 1. Check dedicated spoken instruction / command parser first
  const command = parseSpokenCommand(cleanInput);

  if (command && command.type !== 'conversation_followup') {
    let settingsPatch: Partial<AppSettings> = {};
    let replyText = '';
    let actionMeta: Record<string, unknown> = { commandType: command.type };

    if (command.type === 'switch_voice') {
      const targetProfile = getVoice(command.voiceId);
      settingsPatch = {        previousVoiceId: settings.activeVoiceId,
        activeVoiceId: command.voiceId,
      };
      replyText = `Certainly! I've changed my voice to ${targetProfile.label}.`;
      actionMeta = { ...actionMeta, voiceId: command.voiceId };
    } else if (command.type === 'previous_voice') {      const prevProfile = getVoice(settings.previousVoiceId);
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
          content: candidate.content,          importance: candidate.importance,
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
  const { apiKey } = getEffectiveAIKey(activeProvider);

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
  req.on('close', () => {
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
        onToken: (delta: string) => {
          if (!firstTokenAt) {
            firstTokenAt = Date.now();
            sendEvent('timing', { aiFirstTokenMs: firstTokenAt - requestStart });
          }
          fullReply += delta;
          sendEvent('token', { delta });
        },
        onDone: (finalText: string) => {
          const textToSave = finalText || fullReply;
          const spoken = sanitizeForSpeech(textToSave);
          const totalMs = Date.now() - requestStart;
          sendEvent('done', {
            assistantContent: textToSave,
            spokenContent: spoken,
            personalityUsed: resolvedPersonality,            voiceUsed: nextSettings.activeVoiceId,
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
}