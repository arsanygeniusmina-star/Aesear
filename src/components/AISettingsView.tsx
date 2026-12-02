import React, { useState } from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, AlertCircle, Zap, Save, Check, Info, AlertTriangle } from 'lucide-react';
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
}

const PROVIDER_META: Record<AIProviderId, { name: string; short: string; endpoint: string }> = {
  openrouter: {
    name: 'OpenRouter',
    short: 'OpenRouter',
    endpoint: 'openrouter.ai/api/v1/chat/completions',
  },
  nvidia: {
    name: 'NVIDIA NIM',
    short: 'NVIDIA',
    endpoint: 'integrate.api.nvidia.com/v1/chat/completions',
  },
  gemini: {
    name: 'Google Gemini',
    short: 'Gemini',
    endpoint: '@google/genai server SDK',
  },
  groq: {
    name: 'Groq Whisper',
    short: 'Groq STT',
    endpoint: 'api.groq.com/openai/v1/audio/transcriptions',
  },
};

export const AISettingsView: React.FC<AISettingsViewProps> = ({
  settings,
  aiProviders,
  modelCatalog,
  onUpdateSettings,
  onUpdateProvider,
  onTestProvider,
}) => {
  const [selectedTab, setSelectedTab] = useState<AIProviderId>(
    settings.activeAiProvider
  );
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [customModel, setCustomModel] = useState('');
  const [savedFlash, setSavedFlash] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    latencyMs: number;
    message: string;
  } | null>(null);
  const [testing, setTesting] = useState(false);

  const currentProvider =
    aiProviders.find((p) => p.provider === selectedTab) ?? aiProviders[0];
  const models = modelCatalog[selectedTab] ?? [];
  const age = calculateRobotAge(settings.creationDate);

  const [vercelWarning, setVercelWarning] = useState(false);

  const isVercel = typeof window !== 'undefined' && window.location.hostname.includes('vercel.app');

  const handleSaveProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    const patch: Partial<AIProviderConfig & { apiKey?: string }> = {
      model: customModel.trim() || currentProvider.model,
      timeoutMs: currentProvider.timeoutMs,
      streaming: currentProvider.streaming,
      temperature: currentProvider.temperature,
      maxTokens: currentProvider.maxTokens,
    };
    const hasApiKeyInput = apiKeyDraft.trim();
    if (hasApiKeyInput) {
      if (isVercel) {
        setVercelWarning(true);
        setTimeout(() => setVercelWarning(false), 5000);
        // Don't include API key in patch on Vercel - it won't persist
      } else {
        patch.apiKey = apiKeyDraft.trim();
      }
    }
    await onUpdateProvider(selectedTab, patch);
    if (!isVercel || !hasApiKeyInput) {
      setApiKeyDraft('');
      setCustomModel('');
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 1800);
    }
  };

  const handleRunTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await onTestProvider(selectedTab);
      setTestResult(result);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Active Provider & Identity Creation Date */}
      <motion.section
        className="glass-panel rounded-3xl p-5 sm:p-6"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 400, damping: 35 }}
      >
        <h1 className="font-display text-xl font-semibold text-slate-100">
          AI Brain & Identity Configuration
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          Configure modular AI providers securely on the server. Private API keys stay strictly on the server.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-white/10 pt-5 md:grid-cols-2">
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05, type: 'spring', stiffness: 400, damping: 35 }}
          >
            <label htmlFor="active-ai-provider" className="block text-xs font-medium text-slate-200">
              Active AI Provider
            </label>
            <select
              id="active-ai-provider"
              value={settings.activeAiProvider}
              onChange={(e) =>
                void onUpdateSettings({
                  activeAiProvider: e.target.value as AIProviderId,
                })
              }
              className="glass-input mt-1.5 min-h-[46px] w-full rounded-xl px-3.5 py-2 text-sm text-slate-100"
            >
              <option value="openrouter">OpenRouter</option>
              <option value="nvidia">NVIDIA NIM</option>
              <option value="gemini">Google Gemini</option>
            </select>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1, type: 'spring', stiffness: 400, damping: 35 }}
          >
            <label htmlFor="creation-date-input" className="block text-xs font-medium text-slate-200">
              ARSEAR Creation Date ({age.humanReadable})
            </label>
            <input
              id="creation-date-input"
              type="date"
              value={settings.creationDate.slice(0, 10)}
              onChange={(e) => {
                if (!e.target.value) return;
                void onUpdateSettings({
                  creationDate: new Date(`${e.target.value}T00:00:00.000Z`).toISOString(),
                });
              }}
              className="glass-input mt-1.5 min-h-[46px] w-full rounded-xl px-3.5 py-2 font-mono text-sm text-slate-100"
            />
          </motion.div>
        </div>
      </motion.section>

      {/* Provider Configuration Card */}
      <motion.section
        className="glass-panel rounded-3xl p-5 sm:p-6"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 400, damping: 35, delay: 0.05 }}
      >
        <motion.div
          className="glass-surface grid grid-cols-3 gap-1 rounded-2xl p-1"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1, type: 'spring', stiffness: 400, damping: 35 }}
        >
          {(['openrouter', 'nvidia', 'gemini'] as AIProviderId[]).map((pid) => {
            const cfg = aiProviders.find((p) => p.provider === pid);
            const active = selectedTab === pid;
            return (
              <motion.button
                key={pid}
                type="button"
                onClick={() => {
                  setSelectedTab(pid);
                  setTestResult(null);
                }}
                className={`relative min-h-[44px] rounded-xl px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap truncate ${
                  active ? 'text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
                }`}
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.99 }}
                layout
              >
                {active && (
                  <motion.span
                    layoutId="ai-provider-tab"
                    transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                    className="absolute inset-0 rounded-xl bg-cyan-400"
                  />
                )}
                <span className="relative z-10">
                  {PROVIDER_META[pid].short} · {cfg?.maskedKey ? 'Ready' : 'No Key'}
                </span>
              </motion.button>
            );
          })}
        </motion.div>

        {currentProvider && (
          <motion.form
            onSubmit={handleSaveProvider}
            className="mt-5 space-y-4"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15, type: 'spring', stiffness: 400, damping: 35 }}
          >
            <div className="flex flex-col gap-1 text-xs text-slate-400 sm:flex-row sm:items-center sm:justify-between">
              <span className="truncate">{PROVIDER_META[selectedTab].endpoint}</span>
              <span className="font-mono text-slate-300">
                Key: {currentProvider.maskedKey || 'None set'}
                {currentProvider.hasEnvKey ? ' (env)' : ''}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.05 }}
              >
                <label htmlFor="provider-model-select" className="block text-xs font-medium text-slate-200">
                  Model Selection
                </label>
                <select
                  id="provider-model-select"
                  value={currentProvider.model}
                  onChange={(e) =>
                    void onUpdateProvider(selectedTab, { model: e.target.value })
                  }
                  className="glass-input mt-1.5 min-h-[44px] w-full rounded-xl px-3.5 py-2 text-xs text-slate-100"
                >
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} ({m.contextWindow})
                    </option>
                  ))}
                  {!models.some((m) => m.id === currentProvider.model) && (
                    <option value={currentProvider.model}>
                      {currentProvider.model}
                    </option>
                  )}
                </select>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 }}
              >
                <label htmlFor="custom-model-id" className="block text-xs font-medium text-slate-200">
                  Custom Model ID
                </label>
                <input
                  id="custom-model-id"
                  type="text"
                  value={customModel}
                  onChange={(e) => setCustomModel(e.target.value)}
                  placeholder={currentProvider.model}
                  className="glass-input mt-1.5 min-h-[44px] w-full rounded-xl px-3.5 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600"
                />
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.15 }}
              >
                <label htmlFor="provider-api-key" className="block text-xs font-medium text-slate-200">
                  Server API Key Override
                </label>
                <input
                  id="provider-api-key"
                  type="password"
                  value={apiKeyDraft}
                  onChange={(e) => setApiKeyDraft(e.target.value)}
                  placeholder={
                    currentProvider.maskedKey
                      ? 'Enter new key to replace...'
                      : 'Paste provider API key...'
                  }
                  className="glass-input mt-1.5 min-h-[44px] w-full rounded-xl px-3.5 py-2 text-xs text-slate-100 placeholder:text-slate-500"
                />
                {isVercel && (
                  <motion.p
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="mt-2 flex items-center gap-1.5 text-[11px] text-amber-300"
                  >
                    <Info className="h-3 w-3 flex-shrink-0" aria-hidden="true" />
                    <span>
                      On Vercel, API keys must be set in <strong>Vercel Dashboard → Environment Variables</strong> (not here).
                    </span>
                  </motion.p>
                )}
              </motion.div>

              <motion.div
                className="grid grid-cols-2 gap-3"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2 }}
              >
                <div>
                  <label htmlFor="provider-timeout" className="block text-xs font-medium text-slate-200">
                    Timeout (ms)
                  </label>
                  <input
                    id="provider-timeout"
                    type="number"
                    min={5000}
                    max={60000}
                    step={1000}
                    value={currentProvider.timeoutMs}
                    onChange={(e) =>
                      void onUpdateProvider(selectedTab, {
                        timeoutMs: Number(e.target.value) || 25000,
                      })
                    }
                    className="glass-input mt-1.5 min-h-[44px] w-full rounded-xl px-3 py-2 font-mono text-xs tabular-nums text-slate-100"
                  />
                </div>
                <div className="flex items-end">
                  <label className="glass-surface pressable flex min-h-[44px] w-full cursor-pointer items-center justify-between rounded-xl px-3.5 py-2 text-xs text-slate-200">
                    <span>Streaming</span>
                    <input
                      type="checkbox"
                      checked={currentProvider.streaming}
                      onChange={(e) =>
                        void onUpdateProvider(selectedTab, {
                          streaming: e.target.checked,
                        })
                      }
                      className="h-4 w-4 accent-cyan-400"
                    />
                  </label>
                </div>
              </motion.div>
            </div>

            <motion.div
              className="flex flex-wrap items-center gap-3 pt-2"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.25 }}
            >
              <motion.button
                type="submit"
                className="pressable inline-flex min-h-[46px] items-center gap-2 rounded-2xl bg-cyan-400 px-5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-300 whitespace-nowrap shrink-0"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
              >
                {savedFlash ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Save className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{savedFlash ? 'Saved' : 'Save Settings'}</span>
              </motion.button>

              <motion.button
                type="button"
                onClick={() => void handleRunTest()}
                disabled={testing}
                className="pressable glass-surface inline-flex min-h-[46px] items-center gap-2 rounded-2xl px-4 py-2 text-xs font-medium text-slate-100 hover:bg-white/10 disabled:opacity-40 whitespace-nowrap shrink-0"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
              >
                <Zap className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                <span>{testing ? 'Testing...' : 'Test Connection'}</span>
              </motion.button>
            </motion.div>

            {vercelWarning && (
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.98 }}
                className="flex items-center gap-2.5 rounded-2xl border border-amber-400/40 bg-amber-500/15 p-3.5 text-xs text-amber-100"
                role="alert"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
                <span>
                  <strong>Vercel Deployment Detected:</strong> API keys cannot be saved from the UI.
                  Set <code className="px-1.5 py-0.5 rounded bg-black/30 font-mono text-amber-200">OPENROUTER_API_KEY</code>,{' '}
                  <code className="px-1.5 py-0.5 rounded bg-black/30 font-mono text-amber-200">NVIDIA_API_KEY</code>,{' '}
                  or <code className="px-1.5 py-0.5 rounded bg-black/30 font-mono text-amber-200">GEMINI_API_KEY</code> in
                  Vercel Dashboard → Settings → Environment Variables, then redeploy.
                </span>
              </motion.div>
            )}

            {testResult && (
              <motion.div
                role="status"
                className={`flex items-center gap-2.5 rounded-2xl border p-3.5 text-xs ${
                  testResult.ok
                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-100'
                    : 'border-rose-400/40 bg-rose-500/15 text-rose-100'
                }`}
                initial={{ opacity: 0, y: 8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ type: 'spring', stiffness: 400, damping: 35 }}
              >
                {testResult.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-300" />
                )}
                <span>
                  {testResult.message} ({testResult.latencyMs}ms)
                </span>
              </motion.div>
            )}
          </motion.form>
        )}
      </motion.section>
    </div>
  );
};