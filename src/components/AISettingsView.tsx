import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Activity, AlertCircle, CheckCircle2, Cpu, KeyRound, Mic, Save, Volume2, Zap } from 'lucide-react';
import { calculateRobotAge } from '../core/identity.ts';
import type { AIProviderConfig, AIProviderId, AppSettings } from '../core/types.ts';

interface ModelCatalogItem {
  id: string;
  label: string;
  contextWindow: string;
}

interface AISettingsViewProps {
  settings: AppSettings;
  aiProviders: AIProviderConfig[];
  modelCatalog: Record<AIProviderId, ModelCatalogItem[]>;
  groqConfigured: boolean;
  fishAudioConfigured: boolean;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onUpdateProvider: (
    provider: AIProviderId,
    patch: Partial<AIProviderConfig & { apiKey?: string }>
  ) => Promise<void>;
  onTestProvider: (provider: AIProviderId) => Promise<{
    ok: boolean;
    latencyMs: number;
    message: string;
  }>;
  onSaveGroqApiKey: (apiKey: string) => Promise<void>;
  onSaveFishApiKey: (apiKey: string) => Promise<void>;
}

export const AISettingsView: React.FC<AISettingsViewProps> = ({
  settings,
  aiProviders,
  modelCatalog,
  groqConfigured,
  fishAudioConfigured,
  onUpdateSettings,
  onUpdateProvider,
  onTestProvider,
  onSaveGroqApiKey,
  onSaveFishApiKey,
}) => {
  const provider = aiProviders.find((item) => item.provider === 'nvidia');
  const models = modelCatalog.nvidia || [];
  const [nvidiaKey, setNvidiaKey] = useState('');
  const [groqKey, setGroqKey] = useState('');
  const [fishKey, setFishKey] = useState('');
  const [saving, setSaving] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    latencyMs: number;
    message: string;
  } | null>(null);
  const [notice, setNotice] = useState('');
  const isVercel = typeof window !== 'undefined' && window.location.hostname.includes('vercel.app');
  const age = calculateRobotAge(settings.creationDate);

  const saveKey = async (
    service: 'nvidia' | 'groq' | 'fish',
    value: string
  ) => {
    if (!value.trim()) {
      setNotice('Paste a key before saving.');
      return;
    }
    if (isVercel) {
      const variable = service === 'nvidia'
        ? 'NVIDIA_API_KEY'
        : service === 'groq'
          ? 'GROQ_API_KEY'
          : 'FISH_AUDIO_API_KEY';
      setNotice('For this Vercel deployment, add ' + variable + ' in Project Settings → Environment Variables, then redeploy.');
      return;
    }

    setSaving(service);
    setNotice('');
    try {
      if (service === 'nvidia') {
        await onUpdateProvider('nvidia', { apiKey: value.trim() });
        setNvidiaKey('');
      } else if (service === 'groq') {
        await onSaveGroqApiKey(value.trim());
        setGroqKey('');
      } else {
        await onSaveFishApiKey(value.trim());
        setFishKey('');
      }
      setNotice('Key saved on the server.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'The key could not be saved.');
    } finally {
      setSaving('');
    }
  };

  const runTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      setTestResult(await onTestProvider('nvidia'));
    } catch (err) {
      setTestResult({
        ok: false,
        latencyMs: 0,
        message: err instanceof Error ? err.message : 'NVIDIA NIM test failed.',
      });
    } finally {
      setTesting(false);
    }
  };

  const statusCard = (
    title: string,
    subtitle: string,
    ready: boolean,
    icon: React.ElementType
  ) => {
    const Icon = icon;
    return (
      <div className="glass-surface flex items-center gap-3 rounded-2xl p-4">
        <div className="rounded-xl bg-white/5 p-2.5">
          <Icon className="h-4 w-4 text-cyan-300" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-slate-100">{title}</p>
          <p className="mt-1 text-[11px] text-slate-400">{subtitle}</p>
        </div>
        {ready ? (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" aria-label="Configured" />
        ) : (
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-300" aria-label="Needs configuration" />
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <motion.section
        className="glass-panel rounded-3xl p-5 sm:p-6"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 400, damping: 35 }}
      >
        <div className="flex items-start gap-3">
          <div className="rounded-2xl bg-cyan-400/10 p-3">
            <Cpu className="h-5 w-5 text-cyan-300" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-display text-xl font-semibold text-slate-100">ARSEAR AI Core</h1>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              One language-model brain and two dedicated audio services. No provider switching or silent model fallback.
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-3 md:grid-cols-3">
          {statusCard('NVIDIA NIM', provider?.maskedKey ? 'API key configured' : 'NVIDIA_API_KEY required', Boolean(provider?.maskedKey), Cpu)}
          {statusCard('Groq Whisper', groqConfigured ? 'Voice transcription ready' : 'GROQ_API_KEY required', groqConfigured, Mic)}
          {statusCard('Fish Audio', fishAudioConfigured ? 'Speech generation ready' : 'FISH_AUDIO_API_KEY required', fishAudioConfigured, Volume2)}
        </div>

        <div className="mt-5 rounded-2xl border border-white/10 bg-black/10 p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-100">Only AI brain</span>
            <span className="rounded-full bg-cyan-400/10 px-2.5 py-1 text-[10px] font-semibold text-cyan-200">NVIDIA NIM</span>
          </div>
          <p className="mt-2 text-xs text-slate-400">Nemotron 3.5 Lightning 30B A3B · streaming · 60-second timeout · bounded retry on temporary server errors</p>
          <label htmlFor="nvidia-model" className="mt-4 block text-xs font-medium text-slate-200">NVIDIA model</label>
          <select
            id="nvidia-model"
            value={provider?.model || 'nvidia/nemotron-3.5-lightning-30b-a3b'}
            onChange={(event) => void onUpdateProvider('nvidia', { model: event.target.value })}
            className="glass-input mt-1.5 min-h-[44px] w-full rounded-xl px-3.5 py-2 text-xs text-slate-100"
          >
            {models.map((model) => (
              <option key={model.id} value={model.id}>{model.label} ({model.contextWindow})</option>
            ))}
            {!models.some((model) => model.id === provider?.model) && provider?.model && (
              <option value={provider.model}>{provider.model}</option>
            )}
          </select>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void runTest()}
              disabled={testing}
              className="pressable inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-50"
            >
              <Zap className="h-4 w-4" aria-hidden="true" />
              {testing ? 'Testing NVIDIA…' : 'Test NVIDIA connection'}
            </button>
            <span className="text-[11px] text-slate-500">{provider?.maskedKey || 'No NVIDIA key detected'}</span>
          </div>
        </div>
      </motion.section>

      <motion.section
        className="glass-panel rounded-3xl p-5 sm:p-6"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.05, type: 'spring', stiffness: 400, damping: 35 }}
      >
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-cyan-300" aria-hidden="true" />
          <h2 className="font-display text-sm font-semibold text-slate-100">Server credentials</h2>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-slate-400">
          Keys are sent to server endpoints only. They are never stored in Firestore or exposed in browser requests to the AI vendors.
        </p>

        <div className="mt-5 space-y-5">
          <div>
            <label htmlFor="nvidia-key" className="text-xs font-medium text-slate-200">NVIDIA NIM API key</label>
            <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
              <input id="nvidia-key" type="password" value={nvidiaKey} onChange={(event) => setNvidiaKey(event.target.value)} placeholder={provider?.maskedKey ? 'Enter replacement key' : 'Paste NVIDIA API key'} autoComplete="off" className="glass-input min-h-[44px] flex-1 rounded-xl px-3.5 py-2 text-xs text-slate-100" />
              <button type="button" onClick={() => void saveKey('nvidia', nvidiaKey)} disabled={saving !== ''} className="pressable inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-50"><Save className="h-3.5 w-3.5" />{saving === 'nvidia' ? 'Saving…' : 'Save NVIDIA key'}</button>
            </div>
          </div>

          <div>
            <label htmlFor="groq-key" className="text-xs font-medium text-slate-200">Groq API key · Whisper STT</label>
            <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
              <input id="groq-key" type="password" value={groqKey} onChange={(event) => setGroqKey(event.target.value)} placeholder={groqConfigured ? 'Enter replacement key' : 'Paste Groq API key'} autoComplete="off" className="glass-input min-h-[44px] flex-1 rounded-xl px-3.5 py-2 text-xs text-slate-100" />
              <button type="button" onClick={() => void saveKey('groq', groqKey)} disabled={saving !== ''} className="pressable inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-50"><Save className="h-3.5 w-3.5" />{saving === 'groq' ? 'Saving…' : 'Save Groq key'}</button>
            </div>
          </div>

          <div>
            <label htmlFor="fish-key" className="text-xs font-medium text-slate-200">Fish Audio API key · TTS</label>
            <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
              <input id="fish-key" type="password" value={fishKey} onChange={(event) => setFishKey(event.target.value)} placeholder={fishAudioConfigured ? 'Enter replacement key' : 'Paste Fish Audio API key'} autoComplete="off" className="glass-input min-h-[44px] flex-1 rounded-xl px-3.5 py-2 text-xs text-slate-100" />
              <button type="button" onClick={() => void saveKey('fish', fishKey)} disabled={saving !== ''} className="pressable inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-50"><Save className="h-3.5 w-3.5" />{saving === 'fish' ? 'Saving…' : 'Save Fish key'}</button>
            </div>
          </div>
        </div>

        {notice && (
          <p role="status" className="mt-4 rounded-xl border border-white/10 bg-white/5 p-3 text-xs text-slate-200">{notice}</p>
        )}
        {isVercel && (
          <div className="mt-4 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3.5 text-xs text-amber-100">
            Vercel does not persist keys written to the function filesystem. Add <strong>NVIDIA_API_KEY</strong>, <strong>GROQ_API_KEY</strong>, and <strong>FISH_AUDIO_API_KEY</strong> in Vercel Project Settings → Environment Variables, then redeploy.
          </div>
        )}
        {testResult && (
          <div role="status" className={'mt-4 flex items-center gap-2 rounded-xl border p-3 text-xs ' + (testResult.ok ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-100' : 'border-rose-400/30 bg-rose-500/10 text-rose-100')}>
            {testResult.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
            <span>{testResult.message} ({testResult.latencyMs} ms)</span>
          </div>
        )}
      </motion.section>

      <motion.section className="glass-panel rounded-3xl p-5 sm:p-6" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <h2 className="font-display text-sm font-semibold text-slate-100">Identity</h2>
        <p className="mt-1 text-xs text-slate-400">ARSEAR creation date · {age.humanReadable}</p>
        <label htmlFor="creation-date-input" className="mt-4 block text-xs font-medium text-slate-200">Creation date</label>
        <input
          id="creation-date-input"
          type="date"
          value={settings.creationDate.slice(0, 10)}
          onChange={(event) => {
            if (!event.target.value) return;
            void onUpdateSettings({
              creationDate: new Date(event.target.value + 'T00:00:00.000Z').toISOString(),
            });
          }}
          className="glass-input mt-1.5 min-h-[44px] w-full rounded-xl px-3.5 py-2 font-mono text-xs text-slate-100"
        />
      </motion.section>
    </div>
  );
};
