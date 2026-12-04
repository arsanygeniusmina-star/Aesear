import type { AIProviderConfig, AIProviderId } from '../core/types.ts';
import { getDefaultAIConfig, getEffectiveAIKey } from './secretStore.ts';

export interface ModelCatalogItem {
  id: string;
  label: string;
  contextWindow: string;
}

export const PROVIDER_MODELS: Record<AIProviderId, ModelCatalogItem[]> = {
  nvidia: [
    {
      id: 'nvidia/nemotron-3.5-lightning-30b-a3b',
      label: 'Nemotron 3.5 Lightning 30B A3B · reasoning and agentic workflows',
      contextWindow: '1M',
    },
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

function getNvidiaEndpoint(): string {
  const configured = (process.env.NVIDIA_API_BASE_URL || 'https://integrate.api.nvidia.com/v1')
    .trim()
    .replace(/\/+$/, '');
  return configured.endsWith('/chat/completions')
    ? configured
    : configured + '/chat/completions';
}

function extractErrorMessage(body: string): string {
  try {
    const parsed = JSON.parse(body) as {
      error?: { message?: string } | string;
      message?: string;
    };
    if (typeof parsed.error === 'string') return parsed.error;
    if (parsed.error?.message) return parsed.error.message;
    if (parsed.message) return parsed.message;
  } catch {
    // Keep the short provider response when it is not JSON.
  }
  return body.slice(0, 500) || 'No error details were returned.';
}

async function requestNvidiaNim(params: {
  config: AIProviderConfig;
  apiKey: string;
  systemPrompt: string;
  messages: ChatTurnMessage[];
  callbacks: StreamCallbacks;
  signal?: AbortSignal;
}): Promise<void> {
  const { config, apiKey, systemPrompt, messages, callbacks, signal } = params;
  if (!apiKey.trim()) {
    throw new Error('NVIDIA_API_KEY is missing. Add it to the server environment.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(new Error('NVIDIA NIM timed out after ' + config.timeoutMs + ' ms.')),
    Math.max(5000, config.timeoutMs),
  );
  const abortFromCaller = () => controller.abort(signal?.reason);
  signal?.addEventListener('abort', abortFromCaller, { once: true });

  try {
    let response: Response;
    try {
      response = await fetch(getNvidiaEndpoint(), {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + apiKey,
          'Content-Type': 'application/json',
          Accept: config.streaming ? 'text/event-stream' : 'application/json',
        },
        body: JSON.stringify({
          model: config.model,
          messages: [
            { role: 'system', content: systemPrompt },
            ...messages,
          ],
          temperature: config.temperature,
          max_tokens: Math.min(768, Math.max(128, Math.floor(config.maxTokens))),
          // Nemotron's reasoning phase can dominate voice latency. ARSEAR uses direct, streamed answers.
          reasoning_budget: 0,
          stream: config.streaming,
        }),
        signal: controller.signal,
      });
    } catch (err) {
      if (signal?.aborted) throw new Error('The AI request was cancelled.');
      const message = err instanceof Error ? err.message : String(err);
      throw new Error('Could not reach NVIDIA NIM: ' + message);
    }

    // NVIDIA NIM can acknowledge a queued inference with HTTP 202.
    // Its documented status endpoint returns the completed Chat Completions
    // response when the request is ready.
    let receivedPendingResult = false;
    if (response.status === 202) {
      const pending = await response.json().catch(() => ({})) as { requestId?: string };
      const requestId = typeof pending.requestId === 'string' ? pending.requestId.trim() : '';
      if (!requestId || requestId.length > 64) {
        throw new Error('NVIDIA NIM returned HTTP 202 without a valid requestId.');
      }

      const baseUrl = getNvidiaEndpoint().replace('/chat/completions', '');
      let pollDelayMs = 500;
      let completed = false;

      for (let poll = 0; poll < 30; poll += 1) {
        if (controller.signal.aborted) {
          throw new Error('NVIDIA NIM request was cancelled or timed out while queued.');
        }
        await new Promise((resolve) => setTimeout(resolve, pollDelayMs));
        const pollResponse = await fetch(
          baseUrl + '/status/' + encodeURIComponent(requestId),
          {
            method: 'GET',
            headers: {
              Authorization: 'Bearer ' + apiKey,
              Accept: 'application/json',
            },
            signal: controller.signal,
          },
        );

        if (pollResponse.status === 202) {
          response = pollResponse;
          pollDelayMs = Math.min(1500, pollDelayMs + 200);
          continue;
        }

        response = pollResponse;
        completed = true;
        receivedPendingResult = true;
        break;
      }

      if (!completed) {
        throw new Error('NVIDIA NIM remained queued beyond the polling limit.');
      }
    }

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error('NVIDIA NIM HTTP ' + response.status + ': ' + extractErrorMessage(body));
    }

    if (receivedPendingResult || !config.streaming || !response.body) {
      const json = await response.json() as {
        choices?: Array<{ message?: { content?: string | null } }>;
        usage?: { total_tokens?: number };
      };
      const text = json.choices?.[0]?.message?.content?.trim() || '';
      if (!text) throw new Error('NVIDIA NIM returned an empty response.');
      callbacks.onToken(text);
      callbacks.onDone(text, { totalTokens: json.usage?.total_tokens });
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';
    let totalTokens: number | undefined;
    let sawDone = false;

    const processLine = (rawLine: string) => {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) return;
      const payload = line.slice(5).trim();
      if (!payload) return;
      if (payload === '[DONE]') {
        sawDone = true;
        return;
      }
      try {
        const event = JSON.parse(payload) as {
          choices?: Array<{ delta?: { content?: string | null } }>;
          usage?: { total_tokens?: number };
        };
        const delta = event.choices?.[0]?.delta?.content;
        if (typeof delta === 'string' && delta.length > 0) {
          fullText += delta;
          callbacks.onToken(delta);
        }
        if (typeof event.usage?.total_tokens === 'number') {
          totalTokens = event.usage.total_tokens;
        }
      } catch {
        // Ignore non-JSON SSE comments and keepalive payloads.
      }
    };

    try {
      while (true) {
        if (signal?.aborted) throw new Error('The AI request was cancelled.');
        const item = await reader.read();
        if (item.done) break;
        buffer += decoder.decode(item.value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';
        for (const line of lines) processLine(line);
      }
      buffer += decoder.decode();
      if (buffer.trim()) processLine(buffer);
    } catch (err) {
      await reader.cancel().catch(() => undefined);
      throw err;
    }

    if (!fullText.trim()) {
      throw new Error(sawDone
        ? 'NVIDIA NIM completed without returning answer text.'
        : 'NVIDIA NIM closed the stream without returning an answer.');
    }
    callbacks.onDone(fullText.trim(), { totalTokens });
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abortFromCaller);
  }
}

function isRetryable(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /NVIDIA NIM HTTP (429|500|502|503|504)|Could not reach NVIDIA NIM/i.test(message);
}

export async function streamAIResponse(params: {
  provider?: AIProviderId;
  providerConfig?: Partial<AIProviderConfig>;
  systemPrompt: string;
  messages: ChatTurnMessage[];
  callbacks: StreamCallbacks;
  signal?: AbortSignal;
}): Promise<void> {
  const config: AIProviderConfig = {
    ...getDefaultAIConfig('nvidia'),
    ...(params.providerConfig || {}),
    provider: 'nvidia',
  };
  const { apiKey } = getEffectiveAIKey('nvidia');
  let lastError: unknown;

  // A single bounded retry protects against a transient service/rate-limit error.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (params.signal?.aborted) throw new Error('The AI request was cancelled.');
    try {
      await requestNvidiaNim({
        config,
        apiKey,
        systemPrompt: params.systemPrompt,
        messages: params.messages,
        callbacks: params.callbacks,
        signal: params.signal,
      });
      return;
    } catch (err) {
      lastError = err;
      if (attempt > 0 || !isRetryable(err) || params.signal?.aborted) break;
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
  }
  throw lastError instanceof Error ? lastError : new Error('NVIDIA NIM request failed.');
}

export async function testAIProviderConnection(
  _provider: AIProviderId = 'nvidia',
  providerConfig?: Partial<AIProviderConfig>,
): Promise<{ ok: boolean; provider: AIProviderId; model: string; latencyMs: number; message: string }> {
  const started = Date.now();
  const config: AIProviderConfig = {
    ...getDefaultAIConfig('nvidia'),
    ...(providerConfig || {}),
    provider: 'nvidia',
    maxTokens: 32,
    temperature: 0,
  };
  if (!getEffectiveAIKey('nvidia').apiKey) {
    return {
      ok: false,
      provider: 'nvidia',
      model: config.model,
      latencyMs: Date.now() - started,
      message: 'NVIDIA_API_KEY is not configured on the server.',
    };
  }

  try {
    let reply = '';
    await streamAIResponse({
      provider: 'nvidia',
      providerConfig: config,
      systemPrompt: 'You are ARSEAR. Reply with exactly the word READY.',
      messages: [{ role: 'user', content: 'Connection test. Reply READY.' }],
      callbacks: {
        onToken: (token) => { reply += token; },
        onDone: (fullText) => { reply = fullText; },
      },
    });
    return {
      ok: true,
      provider: 'nvidia',
      model: config.model,
      latencyMs: Date.now() - started,
      message: 'NVIDIA NIM connected: ' + (reply.trim().slice(0, 40) || 'OK'),
    };
  } catch (err) {
    return {
      ok: false,
      provider: 'nvidia',
      model: config.model,
      latencyMs: Date.now() - started,
      message: err instanceof Error ? err.message : 'NVIDIA NIM connection test failed.',
    };
  }
}
