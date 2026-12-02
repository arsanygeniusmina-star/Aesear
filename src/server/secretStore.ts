import fs from 'node:fs';
import path from 'node:path';
import type { AIProviderConfig, AIProviderId } from '../core/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SECRETS_FILE = path.join(DATA_DIR, 'server-secrets.json');

interface SecretMap {
  openrouter?: string;
  nvidia?: string;
  gemini?: string;
  fish_audio_api_key?: string;
  groq?: string;
}

const DEFAULT_AI_CONFIGS: Record<
  AIProviderId,
  Omit<AIProviderConfig, 'hasEnvKey' | 'hasSavedKey' | 'maskedKey'>
> = {
  openrouter: {
    provider: 'openrouter',
    model: 'baidu/ernie-5.5-flash-preview:free',
    timeoutMs: 3000,
    streaming: true,
    temperature: 0.1,
    maxTokens: 100,
  },
  nvidia: {
    provider: 'nvidia',
    model: 'microsoft/phi-3.5-mini-instruct',
    timeoutMs: 3000,
    streaming: true,
    temperature: 0.1,
    maxTokens: 100,
  },
  gemini: {
    provider: 'gemini',
    model: 'gemini-3.1-flash-lite',
    timeoutMs: 3000,
    streaming: true,
    temperature: 0.1,
    maxTokens: 100,
  },
  groq: {
    provider: 'groq',
    model: 'whisper-large-v3-turbo',
    timeoutMs: 3000,
    streaming: false,
    temperature: 0.1,
    maxTokens: 100,
  },
};

function readSecretMap(): SecretMap {
  try {
    if (!fs.existsSync(SECRETS_FILE)) return {};
    const raw = fs.readFileSync(SECRETS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as SecretMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeSecretMap(map: SecretMap): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(SECRETS_FILE, JSON.stringify(map, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
}

export function maskSecret(key: string): string {
  if (!key) return '';
  if (key.length <= 8) return '••••••••';
  return `${key.slice(0, 5)}••••${key.slice(-4)}`;
}

export function getEnvKeyForProvider(provider: AIProviderId): string {
  if (provider === 'openrouter') return process.env.OPENROUTER_API_KEY ?? '';
  if (provider === 'nvidia') return process.env.NVIDIA_API_KEY ?? '';
  if (provider === 'gemini') return process.env.GEMINI_API_KEY ?? '';
  if (provider === 'groq') return process.env.GROQ_API_KEY ?? '';
  return '';
}

export function getServerSecret(keyName: keyof SecretMap): string {
  // On Vercel, file system is not persistent, so only use env vars
  if (process.env.VERCEL) {
    if (keyName === 'fish_audio_api_key') return process.env.FISH_AUDIO_API_KEY ?? '';
    if (keyName === 'groq') return process.env.GROQ_API_KEY ?? '';
    return '';
  }
  const map = readSecretMap();
  return map[keyName] ?? '';
}

export function setServerSecret(
  keyName: keyof SecretMap,
  value: string
): void {
  if (process.env.VERCEL) {
    // On Vercel, we can't persist to filesystem. 
    // Keys should be set via Vercel dashboard environment variables.
    console.warn('setServerSecret called on Vercel - keys must be set via Vercel dashboard');
    return;
  }
  const current = readSecretMap();
  current[keyName] = value.trim();
  writeSecretMap(current);
}

export function getEffectiveAIKey(provider: AIProviderId): {
  apiKey: string;
  hasEnvKey: boolean;
  hasSavedKey: boolean;
  maskedKey: string;
} {
  const envKey = getEnvKeyForProvider(provider);
  const savedKey = getServerSecret(provider);
  const apiKey = envKey || savedKey;
  return {
    apiKey,
    hasEnvKey: Boolean(envKey),
    hasSavedKey: Boolean(savedKey),
    maskedKey: maskSecret(apiKey),
  };
}

export function getDefaultAIConfig(provider: AIProviderId): AIProviderConfig {
  const base = DEFAULT_AI_CONFIGS[provider];
  const secretInfo = getEffectiveAIKey(provider);
  return {
    ...base,
    hasEnvKey: secretInfo.hasEnvKey,
    hasSavedKey: secretInfo.hasSavedKey,
    maskedKey: secretInfo.maskedKey,
  };
}

export function getServerAIKeySummaries(): Record<
  AIProviderId,
  { hasEnvKey: boolean; hasSavedKey: boolean; maskedKey: string }
> {
  return {
    openrouter: (() => {
      const s = getEffectiveAIKey('openrouter');
      return { hasEnvKey: s.hasEnvKey, hasSavedKey: s.hasSavedKey, maskedKey: s.maskedKey };
    })(),
    nvidia: (() => {
      const s = getEffectiveAIKey('nvidia');
      return { hasEnvKey: s.hasEnvKey, hasSavedKey: s.hasSavedKey, maskedKey: s.maskedKey };
    })(),
    gemini: (() => {
      const s = getEffectiveAIKey('gemini');
      return { hasEnvKey: s.hasEnvKey, hasSavedKey: s.hasSavedKey, maskedKey: s.maskedKey };
    })(),
    groq: (() => {
      const s = getEffectiveAIKey('groq');
      return { hasEnvKey: s.hasEnvKey, hasSavedKey: s.hasSavedKey, maskedKey: s.maskedKey };
    })(),
  };
}

export function getDefaultPreferredProvider(): AIProviderId {
  if (getEffectiveAIKey('openrouter').apiKey) return 'openrouter';
  if (getEffectiveAIKey('nvidia').apiKey) return 'nvidia';
  if (getEffectiveAIKey('gemini').apiKey) return 'gemini';
  return 'gemini';
}

export function hasFishAudioApiKey(): boolean {
  const key = process.env.FISH_AUDIO_API_KEY ?? getServerSecret('fish_audio_api_key');
  return Boolean(key);
}

export function getFishAudioApiKey(): string {
  return process.env.FISH_AUDIO_API_KEY ?? getServerSecret('fish_audio_api_key') ?? '';
}