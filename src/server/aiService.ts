import { GoogleGenAI } from '@google/genai';
import type { AIProviderConfig, AIProviderId } from '../core/types.ts';
import { getDefaultAIConfig, getEffectiveAIKey } from './secretStore.ts';

export interface ModelCatalogItem {
  id: string;
  label: string;
  contextWindow: string;
}

export const PROVIDER_MODELS: Record<AIProviderId, ModelCatalogItem[]> = {
  openrouter: [
    // === FREE MODELS (OpenRouter free tier) ===
    { id: 'meta-llama/llama-3.2-3b-instruct:free', label: 'Llama 3.2 3B (Free, Ultra Fast)', contextWindow: '128k' },
    { id: 'meta-llama/llama-3.2-1b-instruct:free', label: 'Llama 3.2 1B (Free, Fastest)', contextWindow: '128k' },
    { id: 'microsoft/phi-3.5-mini-instruct:free', label: 'Phi-3.5 Mini (Free, Fast)', contextWindow: '128k' },
    { id: 'google/gemma-2-9b-it:free', label: 'Gemma 2 9B (Free)', contextWindow: '8k' },
    { id: 'google/gemma-2-2b-it:free', label: 'Gemma 2 2B (Free, Tiny)', contextWindow: '8k' },
    { id: 'qwen/qwen2.5-7b-instruct:free', label: 'Qwen 2.5 7B (Free)', contextWindow: '32k' },
    { id: 'qwen/qwen2.5-3b-instruct:free', label: 'Qwen 2.5 3B (Free, Fast)', contextWindow: '32k' },
    { id: 'mistralai/mistral-7b-instruct:free', label: 'Mistral 7B (Free, Classic)', contextWindow: '32k' },
    { id: 'microsoft/phi-3-mini-128k-instruct:free', label: 'Phi-3 Mini 128k (Free)', contextWindow: '128k' },
    { id: 'huggingfaceh4/zephyr-7b-beta:free', label: 'Zephyr 7B Beta (Free)', contextWindow: '32k' },
    { id: 'nousresearch/nous-hermes-2-mistral-7b-dpo:free', label: 'Nous Hermes 2 Mistral 7B (Free)', contextWindow: '32k' },
    { id: 'openchat/openchat-7b:free', label: 'OpenChat 7B (Free)', contextWindow: '32k' },
    { id: 'undi95/toppy-m-7b:free', label: 'Toppy M 7B (Free)', contextWindow: '32k' },
    { id: 'gryphe/mythomist-7b:free', label: 'Mythomist 7B (Free, Creative)', contextWindow: '32k' },
    { id: 'cognitivecomputations/dolphin-2.9.2-mistral-7b:free', label: 'Dolphin 2.9 Mistral 7B (Free)', contextWindow: '32k' },
    { id: 'baidu/ernie-5.5-flash-preview:free', label: 'ERNIE 5.5 Flash (Free, Chinese/English)', contextWindow: '128k' },
    { id: 'nvidia/nemotron-3-ultra-550b-a55b:free', label: 'Nemotron 3 Ultra 550B (Free, Reasoning)', contextWindow: '128k' },
    
    // === LOW-COST / HIGH-VALUE MODELS ===
    { id: 'openai/gpt-4o-mini', label: 'OpenAI GPT-4o Mini (Fast Voice)', contextWindow: '128k' },
    { id: 'anthropic/claude-3.5-haiku', label: 'Claude 3.5 Haiku (Conversational)', contextWindow: '200k' },
    { id: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash (Low Latency)', contextWindow: '1M' },
    { id: 'meta-llama/llama-3.3-70b-instruct', label: 'Llama 3.3 70B Instruct', contextWindow: '128k' },
    { id: 'meta-llama/llama-3.1-405b-instruct', label: 'Llama 3.1 405B (Flagship)', contextWindow: '128k' },
    { id: 'qwen/qwen-2.5-72b-instruct', label: 'Qwen 2.5 72B (Code/Math)', contextWindow: '32k' },
    { id: 'mistralai/mistral-large-2407', label: 'Mistral Large 2 (Multilingual)', contextWindow: '128k' },
    { id: 'nvidia/nemotron-3-ultra', label: 'Nemotron 3 Ultra (Reasoning)', contextWindow: '128k' },
    { id: 'cohere/command-r-plus', label: 'Command R+ (RAG Optimized)', contextWindow: '128k' },
    { id: 'google/gemini-2.0-flash-exp', label: 'Gemini 2.0 Flash (Experimental)', contextWindow: '1M' },
  ],
  nvidia: [
    { id: 'meta/llama-3.3-70b-instruct', label: 'NVIDIA NIM Llama 3.3 70B', contextWindow: '128k' },
    { id: 'nvidia/llama-3.1-nemotron-70b-instruct', label: 'Llama 3.1 Nemotron 70B', contextWindow: '128k' },
    { id: 'meta/llama-3.1-405b-instruct', label: 'Llama 3.1 405B Instruct', contextWindow: '128k' },
    { id: 'meta/llama-3.2-90b-vision-instruct', label: 'Llama 3.2 90B Vision', contextWindow: '128k' },
    { id: 'meta/llama-3.2-11b-vision-instruct', label: 'Llama 3.2 11B Vision', contextWindow: '128k' },
    { id: 'mistralai/mistral-large-2-instruct', label: 'Mistral Large 2 Instruct', contextWindow: '128k' },
    { id: 'mistralai/mistral-small-24b-instruct', label: 'Mistral Small 24B', contextWindow: '32k' },
    { id: 'microsoft/phi-3.5-mini-instruct', label: 'Phi 3.5 Mini (Fast)', contextWindow: '128k' },
    { id: 'microsoft/phi-3.5-vision-instruct', label: 'Phi 3.5 Vision', contextWindow: '128k' },
    { id: 'google/gemma-2-27b-it', label: 'Gemma 2 27B IT', contextWindow: '8k' },
    { id: 'google/gemma-2-9b-it', label: 'Gemma 2 9B IT', contextWindow: '8k' },
    { id: 'qwen/qwen2.5-72b-instruct', label: 'Qwen 2.5 72B', contextWindow: '32k' },
    { id: 'qwen/qwen2.5-32b-instruct', label: 'Qwen 2.5 32B', contextWindow: '32k' },
    { id: 'nvidia/nemotron-3-ultra', label: 'Nemotron 3 Ultra', contextWindow: '128k' },
    { id: 'nvidia/nemotron-4-340b-instruct', label: 'Nemotron 4 340B', contextWindow: '4k' },
  ],
  gemini: [
    { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite (Ultra Fast)', contextWindow: '1M' },
    { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (Low Latency)', contextWindow: '1M' },
    { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', contextWindow: '1M' },
  ],
};

export interface ChatTurnMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface StreamCallbacks {
  onToken: (delta: string) => void;
  onDone: (fullText: string, usage?: { totalTokens?: number }) => void;
}

async function streamOpenAICompatible(params: {
  url: string;
  apiKey: string;
  extraHeaders?: Record<string, string>;
  config: AIProviderConfig;
  systemPrompt: string;
  messages: ChatTurnMessage[];
  callbacks: StreamCallbacks;
  signal?: AbortSignal;
}): Promise<void> {
  const { url, apiKey, extraHeaders, config, systemPrompt, messages, callbacks, signal } = params;

  // Validate API key before making request
  if (!apiKey || apiKey.trim() === '') {
    throw new Error('No API key provided. Configure in Vercel Dashboard → Environment Variables.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('AI request timed out')), config.timeoutMs);
  if (signal) {
    signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true });
  }

  try {
    console.log(`[NVIDIA] Attempting request to: ${url}`);
    let response: Response;
    try {
      // NVIDIA NIM requires specific headers
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Accept': config.streaming ? 'text/event-stream' : 'application/json',
        'Authorization': `Bearer ${apiKey}`,
        'User-Agent': 'ARSEAR-Companion/1.0',
        ...(extraHeaders ?? {}),
      };
      
      console.log(`[NVIDIA] Request headers:`, Object.keys(headers).reduce((acc, k) => {
        acc[k] = k === 'Authorization' ? 'Bearer ***' : headers[k];
        return acc;
      }, {} as Record<string, string>));

      response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: config.model,
          messages: [
            { role: 'system', content: systemPrompt },
            ...messages,
          ],
          temperature: config.temperature,
          max_tokens: config.maxTokens,
          stream: config.streaming,
        }),
        signal: controller.signal,
      });
    } catch (fetchErr) {
      // Network-level error (DNS, CORS, timeout, connection refused)
      const fetchError = fetchErr instanceof Error ? fetchErr : new Error(String(fetchErr));
      console.error(`[NVIDIA] Network error:`, fetchError.message);
      console.error(`[NVIDIA] Failed URL:`, url);
      console.error(`[NVIDIA] API key present:`, !!apiKey);
      console.error(`[NVIDIA] API key prefix:`, apiKey?.slice(0, 6));
      throw new Error(`Network error: ${fetchError.message}. The NVIDIA API may be blocking Vercel's IP ranges. Try setting NVIDIA_API_BASE_URL to a different endpoint, or use OpenRouter/Gemini instead.`);
    }

    console.log(`[NVIDIA] Response status: ${response.status}`);

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      console.error(`[NVIDIA] Error response:`, errBody);
      throw new Error(`Provider HTTP ${response.status}: ${errBody.slice(0, 240)}`);
    }

    if (!config.streaming || !response.body) {
      const json = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { total_tokens?: number };
      };
      const text = json.choices?.[0]?.message?.content ?? '';
      if (text) callbacks.onToken(text);
      callbacks.onDone(text, { totalTokens: json.usage?.total_tokens });
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';
    let totalTokens: number | undefined;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || !line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (payload === '[DONE]') continue;

        try {
          const parsed = JSON.parse(payload) as {
            choices?: Array<{ delta?: { content?: string }; message?: { content?: string } }>;
            usage?: { total_tokens?: number };
          };
          const delta =
            parsed.choices?.[0]?.delta?.content ??
            parsed.choices?.[0]?.message?.content ??
            '';
          if (delta) {
            fullText += delta;
            callbacks.onToken(delta);
          }
          if (parsed.usage?.total_tokens) {
            totalTokens = parsed.usage.total_tokens;
          }
        } catch {
          // Ignore partial keepalive comments
        }
      }
    }

    callbacks.onDone(fullText, { totalTokens });
  } finally {
    clearTimeout(timer);
  }
}

// Fallback chain: ordered by reliability + cost (free first)
const FALLBACK_CHAIN: Array<{ provider: AIProviderId; model: string; label: string }> = [
  // Primary: OpenRouter free models (highest quota)
  { provider: 'openrouter', model: 'meta-llama/llama-3.2-3b-instruct:free', label: 'Llama 3.2 3B Free' },
  { provider: 'openrouter', model: 'meta-llama/llama-3.2-1b-instruct:free', label: 'Llama 3.2 1B Free' },
  { provider: 'openrouter', model: 'microsoft/phi-3.5-mini-instruct:free', label: 'Phi-3.5 Mini Free' },
  { provider: 'openrouter', model: 'google/gemma-2-9b-it:free', label: 'Gemma 2 9B Free' },
  { provider: 'openrouter', model: 'google/gemma-2-2b-it:free', label: 'Gemma 2 2B Free' },
  { provider: 'openrouter', model: 'qwen/qwen2.5-7b-instruct:free', label: 'Qwen 2.5 7B Free' },
  { provider: 'openrouter', model: 'qwen/qwen2.5-3b-instruct:free', label: 'Qwen 2.5 3B Free' },
  { provider: 'openrouter', model: 'mistralai/mistral-7b-instruct:free', label: 'Mistral 7B Free' },
  { provider: 'openrouter', model: 'microsoft/phi-3-mini-128k-instruct:free', label: 'Phi-3 Mini 128k Free' },
  { provider: 'openrouter', model: 'huggingfaceh4/zephyr-7b-beta:free', label: 'Zephyr 7B Free' },
  { provider: 'openrouter', model: 'nousresearch/nous-hermes-2-mistral-7b-dpo:free', label: 'Nous Hermes 2 Free' },
  { provider: 'openrouter', model: 'openchat/openchat-7b:free', label: 'OpenChat 7B Free' },
  { provider: 'openrouter', model: 'baidu/ernie-5.5-flash-preview:free', label: 'ERNIE 5.5 Flash Free' },
  { provider: 'openrouter', model: 'nvidia/nemotron-3-ultra-550b-a55b:free', label: 'Nemotron 3 Ultra Free' },
  
  // Paid but reliable OpenRouter models
  { provider: 'openrouter', model: 'openai/gpt-4o-mini', label: 'GPT-4o Mini' },
  { provider: 'openrouter', model: 'anthropic/claude-3.5-haiku', label: 'Claude 3.5 Haiku' },
  { provider: 'openrouter', model: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
  
  // Gemini direct (backup)
  { provider: 'gemini', model: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite' },
  
  // NVIDIA NIM (backup)
  { provider: 'nvidia', model: 'microsoft/phi-3.5-mini-instruct', label: 'Phi-3.5 Mini NIM' },
];

// Track provider health to avoid hammering failing services
const providerHealth = new Map<AIProviderId, { failures: number; lastFailure: number; cooldownUntil: number }>();

function isProviderHealthy(provider: AIProviderId): boolean {
  const health = providerHealth.get(provider);
  if (!health) return true;
  if (Date.now() < health.cooldownUntil) return false;
  return health.failures < 5;
}

function recordFailure(provider: AIProviderId, isRateLimit: boolean) {
  const health = providerHealth.get(provider) || { failures: 0, lastFailure: 0, cooldownUntil: 0 };
  health.failures++;
  health.lastFailure = Date.now();
  if (isRateLimit) {
    // Exponential cooldown: 30s, 60s, 120s, 240s, 480s (max 5 failures)
    health.cooldownUntil = Date.now() + Math.min(30000 * Math.pow(2, health.failures - 1), 480000);
  }
  providerHealth.set(provider, health);
}

function recordSuccess(provider: AIProviderId) {
  const health = providerHealth.get(provider);
  if (health) {
    health.failures = Math.max(0, health.failures - 1);
    health.cooldownUntil = 0;
  }
}

async function tryProvider(
  provider: AIProviderId,
  model: string,
  config: AIProviderConfig,
  systemPrompt: string,
  messages: ChatTurnMessage[],
  callbacks: StreamCallbacks,
  signal?: AbortSignal
): Promise<void> {
  const { apiKey } = getEffectiveAIKey(provider);
  if (!apiKey) throw new Error(`No API key for ${provider}`);
  
  const providerConfig = { ...config, model, provider };
  
  if (provider === 'openrouter') {
    await streamOpenAICompatible({
      url: 'https://openrouter.ai/api/v1/chat/completions',
      apiKey,
      extraHeaders: {
        'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000',
        'X-Title': 'ARSEAR Companion Robot',
      },
      config: { ...config, model },
      systemPrompt,
      messages,
      callbacks,
      signal,
    });
    return;
  }
  
  if (provider === 'nvidia') {
    const nvidiaBaseUrls = [
      process.env.NVIDIA_API_BASE_URL,
      'https://integrate.api.nvidia.com/v1',
      'https://api.nvidia.com/v1',
    ].filter(Boolean) as string[];
    
    let lastError: Error | null = null;
    for (const baseUrl of nvidiaBaseUrls) {
      try {
        await streamOpenAICompatible({
          url: `${baseUrl}/chat/completions`,
          apiKey,
          config: { ...config, model },
          systemPrompt,
          messages,
          callbacks,
          signal,
        });
        return;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        if (!/404/.test(lastError.message)) throw lastError;
      }
    }
    throw lastError ?? new Error('All NVIDIA endpoints failed');
  }
  
  if (provider === 'gemini') {
    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey });
    const contents = messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));
    
    const responseStream = await ai.models.generateContentStream({
      model,
      contents,
      config: {
        systemInstruction: systemPrompt,
        temperature: config.temperature,
        maxOutputTokens: config.maxTokens,
      },
    });
    
    let fullText = '';
    for await (const chunk of responseStream) {
      if (signal?.aborted) break;
      const partsText =
        chunk.candidates?.[0]?.content?.parts
          ?.map((p) => (typeof p.text === 'string' ? p.text : ''))
          .join('') ?? '';
      const text = chunk.text || partsText;
      if (text) {
        fullText += text;
        callbacks.onToken(text);
      }
    }
    if (!fullText && !signal?.aborted) {
      const fallbackRes = await ai.models.generateContent({
        model,
        contents,
        config: { systemInstruction: systemPrompt, temperature: config.temperature, maxOutputTokens: config.maxTokens },
      });
      const fallbackText = fallbackRes.text ?? '';
      if (fallbackText) {
        fullText = fallbackText;
        callbacks.onToken(fallbackText);
      }
    }
    if (!fullText) throw new Error(`Model ${model} returned empty response`);
    callbacks.onDone(fullText);
    return;
  }
  
  throw new Error(`Unsupported provider: ${provider}`);
}

// Determine if an error is a rate limit / quota error
function isRateLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /429|503|UNAVAILABLE|high demand|RESOURCE_EXHAUSTED|rate.?limit|quota.?exceeded/i.test(msg);
}

export async function streamAIResponse(params: {
  provider: AIProviderId;
  providerConfig?: Partial<AIProviderConfig>;
  systemPrompt: string;
  messages: ChatTurnMessage[];
  callbacks: StreamCallbacks;
  signal?: AbortSignal;
}): Promise<void> {
  const { provider, providerConfig, systemPrompt, messages, callbacks, signal } = params;
  const defaultCfg = getDefaultAIConfig(provider);
  const config: AIProviderConfig = {
    ...defaultCfg,
    ...(providerConfig ?? {}),
    provider,
  };
  const { apiKey } = getEffectiveAIKey(provider);

  if (!apiKey) {
    throw new Error(`Missing API key for ${provider.toUpperCase()}. Configure in AI Brain Settings.`);
  }

  // Build the fallback chain: start with requested provider/model, then fallbacks
  const requestedModel = config.model || defaultCfg.model;
  const primaryEntry = FALLBACK_CHAIN.find(e => e.provider === provider && e.model === requestedModel);
  const fallbackEntries = FALLBACK_CHAIN.filter(e => !(e.provider === provider && e.model === requestedModel));
  
  const attemptOrder = primaryEntry ? [primaryEntry, ...fallbackEntries] : fallbackEntries;
  
  let lastError: Error | null = null;
  
  for (const entry of attemptOrder) {
    if (signal?.aborted) break;
    if (!isProviderHealthy(entry.provider)) {
      console.log(`[FALLBACK] Skipping ${entry.label} (provider unhealthy)`);
      continue;
    }
    
    const hasKey = getEffectiveAIKey(entry.provider).apiKey;
    if (!hasKey) {
      console.log(`[FALLBACK] Skipping ${entry.label} (no API key)`);
      continue;
    }
    
    console.log(`[FALLBACK] Trying ${entry.label}...`);
    
    try {
      await tryProvider(entry.provider, entry.model, config, systemPrompt, messages, callbacks, signal);
      recordSuccess(entry.provider);
      console.log(`[FALLBACK] Success with ${entry.label}`);
      return;
    } catch (err) {
      const isRateLimit = isRateLimitError(err);
      recordFailure(entry.provider, isRateLimit);
      lastError = err instanceof Error ? err : new Error(String(err));
      console.warn(`[FALLBACK] ${entry.label} failed: ${lastError.message}`);
      
      if (!isRateLimitError(err)) {
        // Non-rate-limit error: if it's the primary requested provider, fail fast
        if (entry === primaryEntry) throw err;
        // Otherwise continue to next fallback
        continue;
      }
      
      // Rate limit: wait before trying next provider
      const delay = 1000 + Math.random() * 1000;
      console.log(`[FALLBACK] Rate limited, waiting ${delay}ms before next provider...`);
      await new Promise(r => setTimeout(r, delay));
    }
  }
  
  throw lastError ?? new Error('All AI providers exhausted (rate limited, no keys, or unhealthy).');
}
    const ai = new GoogleGenAI({ apiKey });
    const contents = messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    // Use only the most reliable, fastest models
    const primaryModel = config.model || 'gemini-3.1-flash-lite';
    const candidateModels = Array.from(
      new Set([primaryModel, 'gemini-3.1-flash-lite'])
    );

    let lastErr: unknown = null;
    for (const modelName of candidateModels) {
      if (signal?.aborted) break;
      // Retry up to 3 times per model with exponential backoff
      for (let attempt = 1; attempt <= 3; attempt++) {
        if (signal?.aborted) break;
        try {
          console.log(`[GEMINI] Trying model: ${modelName} (attempt ${attempt}/3)`);
          const responseStream = await ai.models.generateContentStream({
            model: modelName,
            contents,
            config: {
              systemInstruction: systemPrompt,
              temperature: config.temperature,
              maxOutputTokens: config.maxTokens,
            },
          });

          let fullText = '';
          for await (const chunk of responseStream) {
            if (signal?.aborted) break;
            const partsText =
              chunk.candidates?.[0]?.content?.parts
                ?.map((p) => (typeof p.text === 'string' ? p.text : ''))
                .join('') ?? '';
            const text = chunk.text || partsText;
            if (text) {
              fullText += text;
              callbacks.onToken(text);
            }
          }
          if (!fullText && !signal?.aborted) {
            const fallbackRes = await ai.models.generateContent({
              model: modelName,
              contents,
              config: {
                systemInstruction: systemPrompt,
                temperature: config.temperature,
                maxOutputTokens: config.maxTokens,
              },
            });
            const fallbackText = fallbackRes.text ?? '';
            if (fallbackText) {
              fullText = fallbackText;
              callbacks.onToken(fallbackText);
            }
          }
          if (!fullText) {
            throw new Error(`Model ${modelName} returned an empty response.`);
          }
          callbacks.onDone(fullText);
          return;
        } catch (err) {
          lastErr = err;
          const msg = err instanceof Error ? err.message : String(err);
          console.error(`[GEMINI] Model ${modelName} attempt ${attempt} failed:`, msg);
          
          // Check if error is retryable (503, 429, rate limit)
          const isRetryable = /503|UNAVAILABLE|high demand|429|RESOURCE_EXHAUSTED/i.test(msg);
          
          if (!isRetryable) {
            throw err; // Non-retryable error, fail immediately
          }
          
          // If this is the last attempt for this model, break to next model (or fail)
          if (attempt === 3) {
            console.warn(`[GEMINI] All 3 attempts failed for ${modelName}, moving to next model`);
            break;
          }
          
          // Exponential backoff: 1s, 2s, 4s
          const delayMs = Math.pow(2, attempt) * 1000;
          console.log(`[GEMINI] Retrying in ${delayMs}ms...`);
          await new Promise(r => setTimeout(r, delayMs));
        }
      }
    }

    throw lastErr instanceof Error ? lastErr : new Error('Gemini models temporarily unavailable (rate limited or quota exceeded). Try again later or use OpenRouter.');
  }

  throw new Error(`Unsupported AI provider: ${provider}`);
}

export async function testAIProviderConnection(
  provider: AIProviderId,
  providerConfig?: Partial<AIProviderConfig>
): Promise<{
  ok: boolean;
  provider: AIProviderId;
  model: string;
  latencyMs: number;
  message: string;
}> {
  const started = Date.now();
  const config = { ...getDefaultAIConfig(provider), ...(providerConfig ?? {}), provider };
  const { apiKey } = getEffectiveAIKey(provider);

  if (!apiKey) {
    return {
      ok: false,
      provider,
      model: config.model,
      latencyMs: Date.now() - started,
      message: `No API key configured for ${provider}.`,
    };
  }

  try {
    let reply = '';
    await streamAIResponse({
      provider,
      providerConfig: config,
      systemPrompt: 'You are ARSEAR. Reply with the single word: READY',
      messages: [{ role: 'user', content: 'Connection check.' }],
      callbacks: {
        onToken: (t) => {
          reply += t;
        },
        onDone: (full) => {
          reply = full;
        },
      },
    });
    return {
      ok: true,
      provider,
      model: config.model,
      latencyMs: Date.now() - started,
      message: `Connected (${reply.trim().slice(0, 40) || 'OK'})`,
    };
  } catch (err) {
    return {
      ok: false,
      provider,
      model: config.model,
      latencyMs: Date.now() - started,
      message: err instanceof Error ? err.message : 'Connection test failed',
    };
  }
}
