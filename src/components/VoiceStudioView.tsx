import React, { useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Play,
  Pause,
  Search,
  Square,
  RotateCcw,
  Check,
  Volume2,
  KeyRound,
  Sparkles,
  Trash2,
  Edit3,
  Info,
} from 'lucide-react';
import { DEFAULT_VOICE_PROFILES } from '../core/commands.ts';
import type { AppSettings, VoiceProfile, VoiceProfileId } from '../core/types.ts';

interface FishVoiceResult {
  id: string;
  title: string;
  description: string;
  tags: string[];
  languages: string[];
  authorName: string;
  taskCount: number;
  sampleAudioUrl?: string;
}

interface VoiceStudioViewProps {
  settings: AppSettings;
  voiceProfiles: VoiceProfile[];
  fishAudioConfigured: boolean;
  onSelectVoice: (id: VoiceProfileId) => void;
  onPreviewVoice: (id: VoiceProfileId, testSentence?: string) => void;
  onTestAllVoices: () => void;
  onStopPlayback: () => void;
  onReplayLast: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onUpdateVoiceProfile: (id: VoiceProfileId, patch: Partial<VoiceProfile>) => void;
  onResetVoicesToDefaults: () => Promise<void>;
  onSaveFishApiKey: (apiKey: string) => Promise<void>;
}

export const VoiceStudioView: React.FC<VoiceStudioViewProps> = ({
  settings,
  voiceProfiles,
  fishAudioConfigured,
  onSelectVoice,
  onPreviewVoice,
  onTestAllVoices,
  onStopPlayback,
  onReplayLast,
  onUpdateSettings,
  onUpdateVoiceProfile,
  onResetVoicesToDefaults,
  onSaveFishApiKey,
}) => {
  const [fishKeyInput, setFishKeyInput] = useState('');
  const [savingKey, setSavingKey] = useState(false);
  const [keySavedFlash, setKeySavedFlash] = useState(false);
  const [resetFlash, setResetFlash] = useState(false);
  const [boundIdFlash, setBoundIdFlash] = useState<string | null>(null);
  const [playingSampleId, setPlayingSampleId] = useState<string | null>(null);
  const sampleAudioRef = useRef<HTMLAudioElement | null>(null);

  const [fishQuery, setFishQuery] = useState('english');
  const [fishVoices, setFishVoices] = useState<FishVoiceResult[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [assignTargetId, setAssignTargetId] = useState<VoiceProfileId>('american_male');
  const [customTestText, setCustomTestText] = useState(
    'Hello! This is ARSEAR testing speech clarity through the external Bluetooth speaker.'
  );
  const [expandedVoiceId, setExpandedVoiceId] = useState<VoiceProfileId | null>(null);

  const isVercel = typeof window !== 'undefined' && window.location.hostname.includes('vercel.app');
  const [vercelFishWarning, setVercelFishWarning] = useState(false);

  const handleSaveFishKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isVercel) {
      setVercelFishWarning(true);
      setTimeout(() => setVercelFishWarning(false), 5000);
      return;
    }
    setSavingKey(true);
    try {
      await onSaveFishApiKey(fishKeyInput);
      setFishKeyInput('');
      setKeySavedFlash(true);
      setTimeout(() => setKeySavedFlash(false), 1800);
    } finally {
      setSavingKey(false);
    }
  };

  const handleResetDefaults = async () => {
    await onResetVoicesToDefaults();
    setResetFlash(true);
    setTimeout(() => setResetFlash(false), 1800);
  };

  const handleSearchFishVoices = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLoadingCatalog(true);
    setCatalogError(null);
    try {
      const res = await fetch(
        `/api/tts/fish/voices?q=${encodeURIComponent(fishQuery)}&language=en`
      );
      const data = (await res.json()) as {
        voices?: FishVoiceResult[];
        error?: string;
      };
      if (data.error) {
        setCatalogError(data.error);
      }
      setFishVoices(data.voices ?? []);
    } catch (err) {
      setCatalogError(
        err instanceof Error ? err.message : 'Unable to reach Fish Audio voice catalog.'
      );
    } finally {
      setLoadingCatalog(false);
    }
  };

  const handleBindFishVoice = (voice: FishVoiceResult) => {
    onUpdateVoiceProfile(assignTargetId, {
      provider: 'fish_audio',
      fishAudioReferenceId: voice.id,
      fishAudioModelTitle: voice.title,
    });
    setBoundIdFlash(voice.id);
    setTimeout(() => setBoundIdFlash(null), 1600);
  };

  const toggleSamplePreview = (fv: FishVoiceResult) => {
    if (!fv.sampleAudioUrl) return;
    if (playingSampleId === fv.id) {
      sampleAudioRef.current?.pause();
      setPlayingSampleId(null);
      return;
    }
    if (sampleAudioRef.current) {
      sampleAudioRef.current.pause();
    }
    const audio = new Audio(fv.sampleAudioUrl);
    sampleAudioRef.current = audio;
    setPlayingSampleId(fv.id);
    audio.onended = () => setPlayingSampleId(null);
    audio.onerror = () => setPlayingSampleId(null);
    void audio.play().catch(() => setPlayingSampleId(null));
  };

  return (
    <div className="space-y-5">
      {/* Header & Global Audio Controls */}
      <motion.section
        className="glass-panel rounded-3xl p-5 sm:p-6"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 400, damping: 35 }}
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="font-display text-xl font-semibold text-slate-100">
              Voice Studio & Speaker Tuning
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Curated Fish Audio voices for all four profiles, cardboard enclosure clarity EQ, and Bluetooth playback controls.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <motion.button
              type="button"
              onClick={onTestAllVoices}
              className="pressable inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-300 whitespace-nowrap shrink-0"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
            >
              <Volume2 className="h-4 w-4" aria-hidden="true" />
              <span>Test All 4 Voices</span>
            </motion.button>
            <motion.button
              type="button"
              onClick={onStopPlayback}
              className="pressable glass-surface inline-flex min-h-[44px] items-center gap-2 rounded-2xl px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 whitespace-nowrap shrink-0"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
            >
              <Square className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Stop</span>
            </motion.button>
            <motion.button
              type="button"
              onClick={onReplayLast}
              className="pressable glass-surface inline-flex min-h-[44px] items-center gap-2 rounded-2xl px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 whitespace-nowrap shrink-0"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Replay</span>
            </motion.button>
            <motion.button
              type="button"
              onClick={() => void handleResetDefaults()}
              className="pressable glass-surface inline-flex min-h-[44px] items-center gap-2 rounded-2xl px-3.5 py-2 text-xs font-medium text-cyan-200 hover:bg-white/10 whitespace-nowrap shrink-0"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
            >
              {resetFlash ? (
                <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
              )}
              <span>{resetFlash ? 'Defaults Restored' : 'Curated Fish Defaults'}</span>
            </motion.button>
          </div>
        </div>

        {/* Sliders & Cardboard EQ */}
        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-white/10 pt-5 md:grid-cols-3">
          <motion.div
            className="glass-surface rounded-2xl p-4"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1, type: 'spring', stiffness: 400, damping: 35 }}
          >
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="master-volume" className="font-medium text-slate-200">
                Master Volume
              </label>
              <span className="font-mono tabular-nums text-cyan-300">
                {Math.round(settings.masterVolume * 100)}%
              </span>
            </div>
            <input
              id="master-volume"
              type="range"
              min={0.15}
              max={1.0}
              step={0.05}
              value={settings.masterVolume}
              onChange={(e) =>
                onUpdateSettings({ masterVolume: parseFloat(e.target.value) })
              }
              className="mt-3 h-2 w-full cursor-pointer accent-cyan-400"
            />
          </motion.div>

          <motion.div
            className="glass-surface rounded-2xl p-4"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.14, type: 'spring', stiffness: 400, damping: 35 }}
          >
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="speech-speed" className="font-medium text-slate-200">
                Speaking Speed
              </label>
              <span className="font-mono tabular-nums text-cyan-300">
                {settings.speechSpeed.toFixed(2)}x
              </span>
            </div>
            <input
              id="speech-speed"
              type="range"
              min={0.7}
              max={1.45}
              step={0.05}
              value={settings.speechSpeed}
              onChange={(e) =>
                onUpdateSettings({ speechSpeed: parseFloat(e.target.value) })
              }
              className="mt-3 h-2 w-full cursor-pointer accent-cyan-400"
            />
          </motion.div>

          <motion.div
            className="flex flex-col justify-between gap-2.5"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.18, type: 'spring', stiffness: 400, damping: 35 }}
          >
            <label className="glass-surface pressable flex min-h-[46px] cursor-pointer items-center justify-between gap-3 rounded-2xl px-4 py-2.5 text-xs">
              <span className="font-medium text-slate-200">
                Cardboard Clarity EQ
              </span>
              <input
                type="checkbox"
                checked={settings.cardboardEqEnabled}
                onChange={(e) =>
                  onUpdateSettings({ cardboardEqEnabled: e.target.checked })
                }
                className="h-4 w-4 accent-cyan-400"
              />
            </label>
            <label className="glass-surface pressable flex min-h-[46px] cursor-pointer items-center justify-between gap-3 rounded-2xl px-4 py-2.5 text-xs">
              <span className="font-medium text-slate-200">
                Browser Speech Fallback
              </span>
              <input
                type="checkbox"
                checked={settings.ttsFallbackEnabled}
                onChange={(e) =>
                  onUpdateSettings({ ttsFallbackEnabled: e.target.checked })
                }
                className="h-4 w-4 accent-cyan-400"
              />
            </label>
          </motion.div>
        </div>

        {/* Custom Test Sentence */}
        <motion.div
          className="mt-4"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.22, duration: 0.2 }}
        >
          <label htmlFor="test-sentence" className="block text-xs font-medium text-slate-300">
            Speaker Test Sentence
          </label>
          <input
            id="test-sentence"
            type="text"
            value={customTestText}
            onChange={(e) => setCustomTestText(e.target.value)}
            className="glass-input mt-1.5 min-h-[44px] w-full rounded-2xl px-4 py-2.5 text-sm text-slate-100"
          />
        </motion.div>
      </motion.section>

      {/* Four Primary Voice Profiles Grid */}
      <motion.section
        className="grid grid-cols-1 gap-4 md:grid-cols-2"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.15, duration: 0.2 }}
      >
        {voiceProfiles.map((voice) => {
          const isActive = settings.activeVoiceId === voice.id;
          const curated = DEFAULT_VOICE_PROFILES[voice.id];
          const isCustomId =
            voice.fishAudioReferenceId &&
            voice.fishAudioReferenceId !== curated.fishAudioReferenceId;

          return (
            <motion.article
              key={voice.id}
              layout
              className={`rounded-3xl p-5 transition-colors ${
                isActive ? 'glass-panel-active' : 'glass-panel'
              }`}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 400, damping: 35, delay: 0.05 * (voiceProfiles.indexOf(voice) + 1) }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display text-base font-semibold text-slate-100">
                    {voice.label}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {voice.accent} · {voice.gender === 'male' ? 'Male' : 'Female'} · {voice.langCode}
                  </p>
                </div>
                {isActive && (
                  <motion.span
                    className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-cyan-300"
                    initial={{ scale: 0.8 }}
                    animate={{ scale: 1 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Active
                  </motion.span>
                )}
              </div>

              <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
                {voice.description}
              </p>

              {/* Provider & Fish Audio Reference ID Mapping */}
              <div className="mt-4 space-y-3 border-t border-white/10 pt-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor={`provider-${voice.id}`} className="text-slate-400">
                    TTS Provider
                  </label>
                  <select
                    id={`provider-${voice.id}`}
                    value={voice.provider}
                    onChange={(e) =>
                      onUpdateVoiceProfile(voice.id, {
                        provider: e.target.value as VoiceProfile['provider'],
                      })
                    }
                    className="glass-input min-h-[42px] rounded-xl px-3 py-1.5 text-xs text-slate-100"
                  >
                    <option value="fish_audio">Fish Audio (Preferred)</option>
                    <option value="browser_speech">Browser SpeechSynthesis</option>
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`ref-${voice.id}`}
                      className="text-slate-400"
                    >
                      Fish Audio reference_id
                    </label>
                    {isCustomId && (
                      <motion.button
                        type="button"
                        onClick={() =>
                          onUpdateVoiceProfile(voice.id, {
                            provider: 'fish_audio',
                            fishAudioReferenceId: curated.fishAudioReferenceId,
                            fishAudioModelTitle: curated.fishAudioModelTitle,
                          })}
                        className="pressable text-[11px] font-medium text-cyan-300 underline hover:text-cyan-200"
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                      >
                        Reset default
                      </motion.button>
                    )}
                  </div>
                  <input
                    id={`ref-${voice.id}`}
                    type="text"
                    value={voice.fishAudioReferenceId}
                    onChange={(e) =>
                      onUpdateVoiceProfile(voice.id, {
                        fishAudioReferenceId: e.target.value,
                        fishAudioModelTitle: e.target.value ? 'Custom reference_id' : 'Not mapped',
                      })
                    }
                    placeholder="Paste Fish Audio reference_id or pick below"
                    className="glass-input mt-1.5 min-h-[42px] w-full rounded-xl px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600"
                  />
                  {voice.fishAudioModelTitle && (
                    <span className="mt-1.5 block truncate text-[11px] text-slate-400">
                      Mapped: {voice.fishAudioModelTitle}
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-4 flex items-center gap-2.5">
                <motion.button
                  type="button"
                  onClick={() => onSelectVoice(voice.id)}
                  className={`pressable min-h-[46px] flex-1 rounded-2xl px-4 py-2 text-xs font-semibold whitespace-nowrap ${
                    isActive
                      ? 'bg-cyan-400 text-slate-950'
                      : 'glass-surface text-slate-100 hover:bg-white/10'
                  }`}
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                >
                  {isActive ? 'Selected Voice' : 'Activate Voice'}
                </motion.button>
                <motion.button
                  type="button"
                  onClick={() => onPreviewVoice(voice.id, customTestText)}
                  className="pressable glass-surface inline-flex min-h-[46px] items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-medium text-slate-100 hover:bg-white/10 whitespace-nowrap shrink-0"
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                >
                  <Play className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
                  <span>Preview</span>
                </motion.button>
              </div>
            </motion.article>
          );
        })}
      </motion.section>

      {/* Fish Audio API Key & Live Model Discovery */}
      <motion.section
        className="glass-panel rounded-3xl p-5 sm:p-6"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 400, damping: 35, delay: 0.1 }}
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Fish Audio Integration & Live Voice Discovery
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {fishAudioConfigured ? 'Server Fish Audio key active' : 'No server Fish Audio key yet (browser fallback active)'} · Model {settings.fishAudioModel}
            </p>
          </div>

          <form onSubmit={handleSaveFishKey} className="flex flex-wrap items-center gap-2">
            <label htmlFor="fish-key-input" className="sr-only">
              Fish Audio API Key
            </label>
            <input
              id="fish-key-input"
              type="password"
              value={fishKeyInput}
              onChange={(e) => setFishKeyInput(e.target.value)}
              placeholder={fishAudioConfigured ? 'Replace Fish Audio API key...' : 'Enter Fish Audio API key...'}
              className="glass-input min-h-[44px] w-full rounded-xl px-3.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 sm:w-60"
              disabled={isVercel}
            />
            <motion.button
              type="submit"
              disabled={savingKey || !fishKeyInput.trim() || isVercel}
              className="pressable glass-surface inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium text-slate-100 hover:bg-white/10 disabled:opacity-40 whitespace-nowrap shrink-0"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
            >
              {keySavedFlash ? (
                <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              ) : (
                <KeyRound className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
              )}
              <span>{keySavedFlash ? 'Saved' : 'Save Key'}</span>
            </motion.button>
          </form>
          {isVercel && (
            <motion.p
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-2 flex items-center gap-1.5 text-[11px] text-amber-300"
            >
              <Info className="h-3 w-3 flex-shrink-0" aria-hidden="true" />
              <span>
                On Vercel, Fish Audio key must be set in <strong>Vercel Dashboard → Environment Variables</strong> as <code className="px-1.5 py-0.5 rounded bg-black/30 font-mono text-amber-200">FISH_AUDIO_API_KEY</code>.
              </span>
            </motion.p>
          )}
        </div>

        {/* Search Fish Audio Catalog */}
        <form
          onSubmit={handleSearchFishVoices}
          className="mt-5 flex flex-col gap-2.5 border-t border-white/10 pt-5 sm:flex-row sm:items-center"
        >
          <div className="flex-1">
            <label htmlFor="fish-search-input" className="sr-only">
              Search Fish Audio voice library
            </label>
            <input
              id="fish-search-input"
              type="text"
              value={fishQuery}
              onChange={(e) => setFishQuery(e.target.value)}
              placeholder="Search Fish Audio voices (e.g. British, American, narrator)..."
              className="glass-input min-h-[44px] w-full rounded-xl px-4 py-2 text-xs text-slate-100"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="assign-target" className="text-xs text-slate-400 whitespace-nowrap">
              Bind to:
            </label>
            <select
              id="assign-target"
              value={assignTargetId}
              onChange={(e) => setAssignTargetId(e.target.value as VoiceProfileId)}
              className="glass-input min-h-[44px] rounded-xl px-3 py-2 text-xs text-slate-100"
            >
              {voiceProfiles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
            <motion.button
              type="submit"
              disabled={loadingCatalog}
              className="pressable inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-cyan-500/20 px-4 py-2 text-xs font-semibold text-cyan-200 ring-1 ring-cyan-400/40 hover:bg-cyan-500/30 whitespace-nowrap shrink-0"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{loadingCatalog ? 'Searching...' : 'Browse Fish Voices'}</span>
            </motion.button>
          </div>
        </form>

        {catalogError && (
          <motion.p
            className="mt-3 text-xs text-amber-300"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
          >
            {catalogError}
          </motion.p>
        )}

        {fishVoices.length > 0 && (
          <motion.div
            className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ staggerChildren: 0.04 }}
          >
            {fishVoices.map((fv) => {
              const bound = boundIdFlash === fv.id;
              const isPlaying = playingSampleId === fv.id;
              return (
                <motion.div
                  key={fv.id}
                  className="glass-surface flex flex-col justify-between rounded-2xl p-4"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 35 }}
                  whileHover={{ y: -2 }}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-xs font-semibold text-slate-100 line-clamp-1">
                        {fv.title}
                      </h3>
                      <span className="font-mono text-[11px] tabular-nums text-slate-400 shrink-0">
                        {fv.taskCount.toLocaleString()} uses
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400 line-clamp-2">
                      {fv.description || fv.tags.join(' · ') || 'Fish Audio voice model'}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {fv.languages.slice(0, 3).map((lang) => (
                        <span
                          key={lang}
                          className="text-[10px] px-2 py-0.5 rounded bg-white/5 text-slate-400"
                        >
                          {lang}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    {fv.sampleAudioUrl && (
                      <motion.button
                        type="button"
                        onClick={() => toggleSamplePreview(fv)}
                        className={`pressable inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-medium ${
                          isPlaying
                            ? 'bg-rose-500/20 text-rose-200'
                            : 'glass-surface text-slate-200 hover:bg-white/10'
                        }`}
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                      >
                        {isPlaying ? (
                          <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Play className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
                        )}
                        <span>{isPlaying ? 'Playing' : 'Preview'}</span>
                      </motion.button>
                    )}
                    <motion.button
                      type="button"
                      onClick={() => handleBindFishVoice(fv)}
                      className={`pressable flex-1 min-h-[36px] rounded-xl px-3 py-1.5 text-[11px] font-semibold ${
                        bound
                          ? 'bg-emerald-500/20 text-emerald-200'
                          : 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/40'
                      }`}
                      whileHover={{ scale: 1.01 }}
                      whileTap={{ scale: 0.99 }}
                    >
                      {bound ? 'Bound!' : 'Bind Voice'}
                    </motion.button>
                  </div>
                </motion.div>
              );
            })}
          </motion.div>
        )}
      </motion.section>
    </div>
  );
};