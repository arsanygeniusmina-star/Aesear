import fs from 'node:fs';
import path from 'node:path';
import type { AIProviderConfig, AIProviderId } from '../core/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SECRETS_FILE = path.join(DATA_DIR, 'server-secrets.json');

interface SecretMap {
  nvidia?: string;
  groq?: string;
  fish_audio_api_key?: string;
}

const DEFAULT_AI_CONFIG: Omit<
  AIProviderConfig,
  'hasEnvKey' | 'hasSavedKey' | 'maskedKey'
> = {
  provider: 'nvidia',
  model: process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-lightning-30b-a3b',
  timeoutMs: 30000,
  streaming: true,
  temperature: 0.4,
  maxTokens: 768,
};

function writeSecretMap(map: SecretMap): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(SECRETS_FILE, JSON.stringify(map, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
}

function readSecretMap(): SecretMap {
  try {
    if (!fs.existsSync(SECRETS_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(SECRETS_FILE, 'utf8')) as Record<string, unknown>;
    const clean: SecretMap = {
      nvidia: typeof parsed.nvidia === 'string' ? parsed.nvidia : undefined,
      groq: typeof parsed.groq === 'string' ? parsed.groq : undefined,
      fish_audio_api_key:
        typeof parsed.fish_audio_api_key === 'string' ? parsed.fish_audio_api_key : undefined,
    };

    // Keep only credentials used by the current three-service architecture.
    const allowedKeys = new Set(['nvidia', 'groq', 'fish_audio_api_key']);
    if (Object.keys(parsed).some((key) => !allowedKeys.has(key))) writeSecretMap(clean);
    return clean;
  } catch {
    return {};
  }
}

export function maskSecret(key: string): string {
  if (!key) return '';
  if (key.length <= 8) return '••••••••';
  return key.slice(0, 5) + '••••' + key.slice(-4);
}

export function getServerSecret(keyName: keyof SecretMap): string {
  if (keyName === 'nvidia') {
    return process.env.NVIDIA_API_KEY || (process.env.VERCEL ? '' : readSecretMap().nvidia || '');
  }
  if (keyName === 'groq') {
    return process.env.GROQ_API_KEY || (process.env.VERCEL ? '' : readSecretMap().groq || '');
  }
  return process.env.FISH_AUDIO_API_KEY ||
    process.env.FISH_API_KEY ||
    (process.env.VERCEL ? '' : readSecretMap().fish_audio_api_key || '');
}

export function setServerSecret(keyName: keyof SecretMap, value: string): void {
  if (process.env.VERCEL) {
    console.warn(keyName + ' must be configured as a Vercel environment variable.');
    return;
  }
  const current = readSecretMap();
  current[keyName] = value.trim();
  writeSecretMap(current);
}

export function getEffectiveAIKey(_provider: AIProviderId = 'nvidia'): {
  apiKey: string;
  hasEnvKey: boolean;
  hasSavedKey: boolean;
  maskedKey: string;
} {
  const envKey = process.env.NVIDIA_API_KEY || '';
  const savedKey = process.env.VERCEL ? '' : readSecretMap().nvidia || '';
  const apiKey = envKey || savedKey;
  return {
    apiKey,
    hasEnvKey: Boolean(envKey),
    hasSavedKey: Boolean(savedKey),
    maskedKey: maskSecret(apiKey),
  };
}

export function getDefaultAIConfig(_provider: AIProviderId = 'nvidia'): AIProviderConfig {
  const key = getEffectiveAIKey('nvidia');
  return {
    ...DEFAULT_AI_CONFIG,
    hasEnvKey: key.hasEnvKey,
    hasSavedKey: key.hasSavedKey,
    maskedKey: key.maskedKey,
  };
}

export function getServerAIKeySummaries(): Record<
  AIProviderId,
  { hasEnvKey: boolean; hasSavedKey: boolean; maskedKey: string }
> {
  const key = getEffectiveAIKey('nvidia');
  return {
    nvidia: {
      hasEnvKey: key.hasEnvKey,
      hasSavedKey: key.hasSavedKey,
      maskedKey: key.maskedKey,
    },
  };
}

export function getDefaultPreferredProvider(): AIProviderId {
  return 'nvidia';
}

export function getGroqApiKey(): string {
  return getServerSecret('groq');
}

export function hasGroqApiKey(): boolean {
  return Boolean(getGroqApiKey());
}

export function getFishAudioApiKey(): string {
  return getServerSecret('fish_audio_api_key');
}

export function hasFishAudioApiKey(): boolean {
  return Boolean(getFishAudioApiKey());
}
