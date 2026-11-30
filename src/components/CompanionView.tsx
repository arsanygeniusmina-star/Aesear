import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Mic,
  MicOff,
  Square,
  RotateCcw,
  Send,
  Plus,
  Trash2,
  Search,
  Volume2,
  MessageSquare,
  SlidersHorizontal,
  Check,
} from 'lucide-react';
import { calculateRobotAge } from '../core/identity.ts';
import { AcousticCoreRing } from './AcousticCoreRing.tsx';
import { GlassBottomSheet } from './GlassBottomSheet.tsx';
import type {
  AppSettings,
  ConversationRecord,
  MessageRecord,
  PersonalityMode,
  PipelineMetrics,
  VoiceProfile,
  VoiceProfileId,
} from '../core/types.ts';

export type RobotLoopState = 'idle' | 'listening' | 'processing' | 'speaking';

interface CompanionViewProps {
  settings: AppSettings;
  activeVoice: VoiceProfile;
  voiceProfiles: VoiceProfile[];
  conversations: ConversationRecord[];
  activeConversationId: string;
  messages: MessageRecord[];
  streamingReply: string;
  loopState: RobotLoopState;
  interimTranscript: string;
  lastTtsEngine: 'fish_audio' | 'browser_speech' | 'none';
  bluetoothLikelyConnected: boolean;
  micPermission: string;
  pipelineMetrics: PipelineMetrics | null;
  lastError: string | null;
  onToggleListening: () => void;
  onStopSpeaking: () => void;
  onReplayLast: () => void;
  onSendMessage: (text: string) => void;
  onSelectVoice: (voiceId: VoiceProfileId) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSelectConversation: (id: string) => void;
  onCreateConversation: () => void;
  onDeleteConversation: (id: string) => void;
  onDismissError: () => void;
  onOpenQuickHub: () => void;
}

export const CompanionView: React.FC<CompanionViewProps> = ({
  settings,
  activeVoice,
  voiceProfiles,
  conversations,
  activeConversationId,
  messages,
  streamingReply,
  loopState,
  interimTranscript,
  lastTtsEngine,
  bluetoothLikelyConnected,
  micPermission,
  pipelineMetrics,
  lastError,
  onToggleListening,
  onStopSpeaking,
  onReplayLast,
  onSendMessage,
  onSelectVoice,
  onUpdateSettings,
  onSelectConversation,
  onCreateConversation,
  onDeleteConversation,
  onDismissError,
  onOpenQuickHub,
}) => {
  const [textInput, setTextInput] = useState('');
  const [convSearch, setConvSearch] = useState('');
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const transcriptEndRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const age = calculateRobotAge(settings.creationDate);

  // Smooth scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamingReply]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = textInput.trim();
    if (!trimmed || loopState === 'processing') return;
    setTextInput('');
    onSendMessage(trimmed);
    inputRef.current?.focus();
  };

  const filteredConversations = conversations.filter((c) => {
    if (!convSearch.trim()) return true;
    const q = convSearch.toLowerCase();
    return c.title.toLowerCase().includes(q) || c.summary.toLowerCase().includes(q);
  });

  const statusLabel =
    loopState === 'listening'
      ? 'Listening via mic'
      : loopState === 'processing'
        ? 'Thinking'
        : loopState === 'speaking'
          ? 'Speaking out loud'
          : 'Ready for voice';

  const handlePersonalityChange = (mode: PersonalityMode) => {
    onUpdateSettings({
      personalityMode: mode,
      activePersonality: mode === 'auto' ? settings.activePersonality : mode,
    });
  };

  const renderSessionsBody = () => (
    <>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-sm font-semibold text-slate-100">
          Conversations
        </h2>
        <button
          type="button"
          onClick={onCreateConversation}
          className="pressable inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-cyan-500/15 px-3.5 py-2 text-xs font-semibold text-cyan-200 ring-1 ring-cyan-400/30 hover:bg-cyan-500/25 whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>New Chat</span>
        </button>
      </div>

      <div className="relative mt-3">
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <label htmlFor="conv-search" className="sr-only">
          Search conversations
        </label>
        <input
          id="conv-search"
          type="search"
          value={convSearch}
          onChange={(e) => setConvSearch(e.target.value)}
          placeholder="Search conversations..."
          className="glass-input min-h-[44px] w-full rounded-xl py-2 pl-10 pr-3.5 text-xs text-slate-100 placeholder:text-slate-500"
        />
      </div>

      <ul className="glass-scroll mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1">
        {filteredConversations.map((c) => {
          const active = c.id === activeConversationId;
          return (
            <li key={c.id} className="flex items-center gap-1.5">
              <motion.button
                type="button"
                onClick={() => {
                  onSelectConversation(c.id);
                  setSessionsOpen(false);
                }}
                className={`pressable flex min-h-[48px] flex-1 flex-col items-start justify-center rounded-xl px-3.5 py-2 text-left ${
                  active
                    ? 'glass-panel-active text-cyan-100'
                    : 'glass-surface text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.99 }}
                layout
              >
                <span className="w-full truncate text-xs font-medium">{c.title}</span>
                <span className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-400">
                  {new Date(c.updatedAt).toLocaleDateString()} · {c.messageCount ?? 0} msgs
                </span>
              </motion.button>
              {conversations.length > 1 && (
                <button
                  type="button"
                  aria-label={`Delete conversation ${c.title}`}
                  onClick={() => onDeleteConversation(c.id)}
                  className="pressable inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-500/20 hover:text-rose-200"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-12 lg:items-stretch lg:gap-6">
      {/* MOBILE COMPACT STATUS BAR (< lg) */}
      <section className="glass-panel rounded-3xl p-4 lg:hidden animate-spring-enter">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <AcousticCoreRing
              state={loopState}
              size="sm"
              onClick={onToggleListening}
              ariaLabel={loopState === 'listening' ? 'Stop listening' : 'Start voice'}
            />
            <div className="min-w-0">
              <h1 className="truncate font-display text-base font-semibold text-slate-100">
                ARSEAR
              </h1>
              <p className="truncate text-xs text-slate-400">
                {statusLabel} · {activeVoice.shortLabel} · <span className="capitalize">{settings.activePersonality}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <motion.button
              type="button"
              onClick={() => setSessionsOpen(true)}
              aria-label="Open conversations"
              className="pressable glass-surface inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 whitespace-nowrap"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
            >
              <MessageSquare className="h-4 w-4 text-cyan-300" aria-hidden="true" />
              <span className="font-mono tabular-nums">{conversations.length}</span>
            </motion.button>
            <motion.button
              type="button"
              onClick={onOpenQuickHub}
              aria-label="Quick voice and controls"
              className="pressable glass-surface inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-2xl text-slate-200 hover:bg-white/10"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
            >
              <SlidersHorizontal className="h-4 w-4 text-cyan-300" aria-hidden="true" />
            </motion.button>
          </div>
        </div>
      </section>

      {/* DESKTOP LEFT COLUMN (lg+) */}
      <section className="hidden space-y-5 lg:col-span-5 lg:block">
        <motion.div
          className="glass-panel rounded-3xl p-6"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 400, damping: 35, delay: 0.05 }}
        >
          <div className="flex items-center gap-4">
            <AcousticCoreRing
              state={loopState}
              size="xl"
              onClick={onToggleListening}
              ariaLabel={loopState === 'listening' ? 'Stop listening' : 'Start voice'}
            />
            <div className="min-w-0">
              <h1 className="font-display text-xl font-semibold tracking-tight text-slate-100">
                ARSEAR Voice Core
              </h1>
              <p className="mt-0.5 text-xs text-slate-400">
                Built by Arsany · {age.humanReadable} · Cardboard / Android
              </p>
              <p className="mt-1.5 text-xs font-medium text-cyan-300">
                {statusLabel} · {bluetoothLikelyConnected ? 'External Bluetooth Audio' : 'System Audio'} · Mic {micPermission}
              </p>
            </div>
          </div>

          {/* 1-Tap Voice Switcher */}
          <div className="mt-5 border-t border-white/10 pt-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Speaking Voice (Fish Audio)</span>
              <span className="truncate font-mono text-[11px] text-cyan-300">
                {activeVoice.fishAudioModelTitle || activeVoice.shortLabel}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {voiceProfiles.map((v) => {
                const selected = settings.activeVoiceId === v.id;
                return (
                  <motion.button
                    key={v.id}
                    type="button"
                    onClick={() => onSelectVoice(v.id)}
                    className={`pressable min-h-[44px] rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors whitespace-nowrap truncate ${
                      selected
                        ? 'glass-panel-active text-cyan-100'
                        : 'glass-surface text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                    whileHover={{ scale: 1.01 }}
                    whileTap={{ scale: 0.99 }}
                    layout
                  >
                    {v.label}
                  </motion.button>
                );
              })}
            </div>
          </div>

          {/* 1-Tap Personality Mode */}
          <div className="mt-4">
            <span className="block text-xs text-slate-400">Personality Mode</span>
            <div className="glass-surface mt-2 grid grid-cols-3 gap-1 rounded-xl p-1">
              {(['auto', 'friend', 'scientist'] as PersonalityMode[]).map((mode) => {
                const active = settings.personalityMode === mode;
                return (
                  <motion.button
                    key={mode}
                    type="button"
                    onClick={() => handlePersonalityChange(mode)}
                    className={`relative min-h-[40px] rounded-lg px-2 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                      active ? 'text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    layout
                  >
                    {active && (
                      <motion.span
                        layoutId="desktop-persona-pill"
                        transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                        className="absolute inset-0 rounded-lg bg-cyan-400"
                      />
                    )}
                    <span className="relative z-10">{mode}</span>
                  </motion.button>
                );
              })}
            </div>
          </div>

          {/* Primary Voice Action Buttons */}
          <div className="mt-5 flex flex-col gap-2.5">
            <motion.button
              type="button"
              onClick={onToggleListening}
              aria-pressed={loopState === 'listening'}
              className={`pressable flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-2xl px-5 py-3 text-sm font-semibold whitespace-nowrap ${
                loopState === 'listening'
                  ? 'bg-rose-500 text-white hover:bg-rose-400 shadow-lg shadow-rose-950/50 animate-pulse-rose'
                  : 'bg-cyan-400 text-slate-950 hover:bg-cyan-300 shadow-lg shadow-cyan-950/40'
              }`}
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.98 }}
            >
              {loopState === 'listening' ? (
                <>
                  <MicOff className="h-5 w-5" aria-hidden="true" />
                  <span>Stop Listening</span>
                </>
              ) : (
                <>
                  <Mic className="h-5 w-5" aria-hidden="true" />
                  <span>Start Hands-Free Voice</span>
                </>
              )}
            </motion.button>

            <div className="grid grid-cols-2 gap-2.5">
              <motion.button
                type="button"
                onClick={onStopSpeaking}
                disabled={loopState !== 'speaking' && loopState !== 'processing'}
                className="pressable glass-surface inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap"
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.98 }}
              >
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Stop</span>
              </motion.button>
              <motion.button
                type="button"
                onClick={onReplayLast}
                className="pressable glass-surface inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 whitespace-nowrap"
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.98 }}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Repeat Last</span>
              </motion.button>
            </div>
          </div>

          {pipelineMetrics && (
            <motion.div
              className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-xs text-slate-400"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1, duration: 0.2 }}
            >
              <span className="flex items-center gap-1.5">
                {lastTtsEngine === 'fish_audio' ? (
                  <>
                    <span className="h-2 w-2 rounded-full bg-cyan-400 animate-pulse-glow" aria-hidden="true" />
                    Fish Audio S2.1
                  </>
                ) : lastTtsEngine === 'browser_speech' ? (
                  <>
                    <span className="h-2 w-2 rounded-full bg-amber-400" aria-hidden="true" />
                    Browser Fallback
                  </>
                ) : (
                  <>
                    <span className="h-2 w-2 rounded-full bg-slate-500" aria-hidden="true" />
                    Audio Idle
                  </>
                )}
              </span>
              <span className="font-mono tabular-nums text-slate-300">
                {pipelineMetrics.aiFirstTokenMs !== undefined && `${pipelineMetrics.aiFirstTokenMs}ms · `}
                {pipelineMetrics.totalResponseMs !== undefined && `${pipelineMetrics.totalResponseMs}ms`}
              </span>
            </motion.div>
          )}
        </motion.div>

        <motion.div
          className="glass-panel rounded-3xl p-5"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 400, damping: 35, delay: 0.1 }}
        >
          {renderSessionsBody()}
        </motion.div>
      </section>

      {/* LIVE TRANSCRIPT + THUMB-ZONE CONTROLS (Right col desktop / Main stretch area mobile) */}
      <motion.section
        className="glass-panel flex flex-col rounded-3xl lg:col-span-7"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 400, damping: 35, delay: 0.08 }}
      >
        {/* Transcript Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <h2 className="truncate font-display text-sm font-semibold text-slate-100">
              Live Interaction Transcript
            </h2>
            <p className="truncate text-xs text-slate-400">
              Half-duplex {settings.halfDuplexEnabled ? 'active' : 'off'} · {activeVoice.shortLabel}
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-slate-300">
            <Volume2 className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
            <span className="font-mono tabular-nums">
              {Math.round(settings.masterVolume * 100)}% · {settings.speechSpeed.toFixed(1)}x
            </span>
          </span>
        </div>

        {/* Banners (Interim transcript / Error) */}
        <AnimatePresence>
          {(interimTranscript || lastError) && (
            <motion.div
              initial={{ opacity: 0, y: -12, height: 0 }}
              animate={{ opacity: 1, y: 0, height: 'auto' }}
              exit={{ opacity: 0, y: -8, height: 0 }}
              transition={{ type: 'spring', stiffness: 450, damping: 35 }}
              className="space-y-2 border-b border-white/10 px-4 py-3 sm:px-5"
            >
              {interimTranscript && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="rounded-2xl border border-cyan-400/35 bg-cyan-500/12 p-3 text-sm text-cyan-100"
                >
                  <span className="block text-[11px] font-medium text-cyan-300">Hearing speech</span>
                  <p className="mt-0.5">{interimTranscript}</p>
                </motion.div>
              )}
              {lastError && (
                <motion.div
                  role="alert"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="flex items-start justify-between gap-3 rounded-2xl border border-rose-400/40 bg-rose-500/15 p-3 text-xs text-rose-100"
                >
                  <span>{lastError}</span>
                  <button
                    type="button"
                    onClick={onDismissError}
                    className="pressable shrink-0 font-semibold text-rose-200 underline hover:text-white"
                  >
                    Dismiss
                  </button>
                </motion.div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Messages Feed */}
        <div
          data-testid="transcript-list"
          className="glass-scroll flex-1 space-y-4 overflow-y-auto px-4 py-4 min-h-[260px] max-h-[48dvh] sm:px-5 lg:max-h-[540px]"
        >
          {messages.length === 0 && !streamingReply && (
            <div className="flex h-full min-h-[220px] flex-col items-center justify-center px-2 text-center">
              <p className="font-display text-sm font-medium text-slate-100">
                ARSEAR is ready to listen.
              </p>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
                Tap Hands-Free Voice below to speak into your external microphone, or choose a quick starter prompt.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {[
                  'Who created you?',
                  'Change your voice to British male',
                  'How does the human heart work?',
                ].map((sample) => (
                  <motion.button
                    key={sample}
                    type="button"
                    onClick={() => onSendMessage(sample)}
                    className="pressable glass-surface min-h-[44px] rounded-xl px-3.5 py-2 text-xs text-slate-200 hover:border-cyan-400/40 hover:text-cyan-200"
                    whileHover={{ scale: 1.02, borderColor: 'rgba(34, 211, 238, 0.6)' }}
                    whileTap={{ scale: 0.98 }}
                  >
                    {sample}
                  </motion.button>
                ))}
              </div>
            </div>
          )}

          <AnimatePresence>
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <motion.article
                  key={msg.id}
                  initial={{ opacity: 0, y: 8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.97 }}
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <motion.div
                    className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed sm:max-w-[85%] ${
                      isUser
                        ? 'bg-cyan-500/18 text-slate-50 ring-1 ring-cyan-400/35'
                        : 'glass-surface text-slate-100'
                    }`}
                    whileHover={{ scale: 1.01 }}
                    layout
                  >
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  </motion.div>
                  <div className="mt-1 flex items-center gap-2 px-1 text-[11px] text-slate-400">
                    <span>{isUser ? 'Speaker' : 'ARSEAR'}</span>
                    {msg.personalityUsed && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{msg.personalityUsed}</span>
                      </>
                    )}
                    {msg.voiceUsed && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{msg.voiceUsed.replace('_', ' ')}</span>
                      </>
                    )}
                    {msg.latencyMs ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{msg.latencyMs}ms</span>
                      </>
                    ) : null}
                  </div>
                </motion.article>
              );
            })}
          </AnimatePresence>

          {streamingReply && (
            <motion.article
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex flex-col items-start"
            >
              <div className="glass-surface max-w-[90%] rounded-2xl border-cyan-400/35 px-4 py-3 text-sm leading-relaxed text-slate-100">
                <p className="whitespace-pre-wrap">{streamingReply}</p>
              </div>
              <span className="mt-1 px-1 text-[11px] text-cyan-300">Generating response...</span>
            </motion.article>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* MOBILE THUMB-ZONE QUICK CONTROLS (< lg) */}
        <motion.div
          className="border-t border-white/10 px-4 pt-3 pb-2 space-y-2.5 lg:hidden"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15, type: 'spring', stiffness: 400, damping: 35 }}
        >
          {/* Quick 1-Tap Voice Selector Strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {voiceProfiles.map((v) => {
              const active = settings.activeVoiceId === v.id;
              return (
                <motion.button
                  key={v.id}
                  type="button"
                  onClick={() => onSelectVoice(v.id)}
                  className={`pressable min-h-[40px] shrink-0 rounded-xl px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                    active
                      ? 'bg-cyan-400 text-slate-950 font-semibold shadow-lg shadow-cyan-950/40'
                      : 'glass-surface text-slate-300 hover:text-white'
                  }`}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  layout
                >
                  {v.shortLabel}
                </motion.button>
              );
            })}
          </div>

          {/* Primary Thumb Voice Actions */}
          <div className="flex items-center gap-2">
            <motion.button
              type="button"
              onClick={onToggleListening}
              aria-pressed={loopState === 'listening'}
              className={`pressable flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold whitespace-nowrap ${
                loopState === 'listening'
                  ? 'bg-rose-500 text-white shadow-lg shadow-rose-950/50 animate-pulse-rose'
                  : 'bg-cyan-400 text-slate-950 shadow-lg shadow-cyan-950/40'
              }`}
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.98 }}
            >
              {loopState === 'listening' ? (
                <>
                  <MicOff className="h-4 w-4" aria-hidden="true" />
                  <span>Stop Mic</span>
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" aria-hidden="true" />
                  <span>Hands-Free Voice</span>
                </>
              )}
            </motion.button>

            <motion.button
              type="button"
              onClick={onStopSpeaking}
              aria-label="Stop speaking"
              disabled={loopState !== 'speaking' && loopState !== 'processing'}
              className="pressable glass-surface inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-2xl text-slate-200 disabled:opacity-35"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
            >
              <Square className="h-4 w-4" aria-hidden="true" />
            </motion.button>

            <motion.button
              type="button"
              onClick={onReplayLast}
              aria-label="Repeat last response"
              className="pressable glass-surface inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-2xl text-slate-200"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </motion.button>
          </div>
        </motion.div>

        {/* Manual Text Input Composer */}
        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 border-t border-white/10 p-3.5 sm:p-4"
        >
          <label htmlFor="manual-text-input" className="sr-only">
            Type a message or voice command for ARSEAR
          </label>
          <input
            ref={inputRef}
            id="manual-text-input"
            type="text"
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder="Message ARSEAR or give a voice command..."
            className="glass-input min-h-[46px] flex-1 rounded-2xl px-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-500"
          />
          <motion.button
            type="submit"
            disabled={!textInput.trim() || loopState === 'processing'}
            className="pressable inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-cyan-400 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-300 disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap shrink-0"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Send</span>
          </motion.button>
        </form>
      </motion.section>

      {/* Mobile Sessions Glass Sheet */}
      <GlassBottomSheet
        open={sessionsOpen}
        onClose={() => setSessionsOpen(false)}
        title="Conversations"
        subtitle={`${conversations.length} saved session${conversations.length === 1 ? '' : 's'}`}
      >
        {renderSessionsBody()}
      </GlassBottomSheet>
    </div>
  );
};