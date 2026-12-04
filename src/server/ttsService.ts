import { DEFAULT_VOICE_PROFILES } from '../core/commands.ts';
import type { VoiceProfile, VoiceProfileId } from '../core/types.ts';
import { getServerSecret } from './secretStore.ts';

export function getFishAudioApiKey(): string {
  return process.env.FISH_AUDIO_API_KEY || getServerSecret('fish_audio_api_key') || '';
}

export function hasFishAudioApiKey(): boolean {
  return Boolean(getFishAudioApiKey());
}

export interface FishAudioVoiceItem {
  id: string;
  title: string;
  description: string;
  tags: string[];
  languages: string[];
  authorName: string;
  taskCount: number;
  sampleAudioUrl?: string;
}

export async function listFishAudioVoices(params: {
  query?: string;
  language?: string;
  pageSize?: number;
}): Promise<{ voices: FishAudioVoiceItem[]; error?: string }> {
  const apiKey = getFishAudioApiKey();
  const url = new URL('https://api.fish.audio/model');
  url.searchParams.set('page_size', String(params.pageSize ?? 20));
  url.searchParams.set('page_number', '1');
  url.searchParams.set('sort_by', 'task_count');
  if (params.language) url.searchParams.set('language', params.language);
  if (params.query?.trim()) url.searchParams.set('title', params.query.trim());

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url.toString(), { method: 'GET', headers, signal: controller.signal });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { voices: [], error: `Fish Audio model catalog returned HTTP ${res.status}: ${txt.slice(0, 180)}` };
    }
    const data = (await res.json()) as {
      items?: Array<{
        _id: string; title?: string; description?: string; tags?: string[];
        languages?: string[]; task_count?: number; author?: { nickname?: string };
        samples?: Array<{ audio?: string }>;
      }>;
    };
    const voices: FishAudioVoiceItem[] = (data.items ?? []).map((item) => ({
      id: item._id,
      title: item.title || 'Untitled Voice',
      description: item.description || '',
      tags: Array.isArray(item.tags) ? item.tags : [],
      languages: Array.isArray(item.languages) ? item.languages : [],
      authorName: item.author?.nickname || 'Fish Audio Community',
      taskCount: Number(item.task_count ?? 0),
      sampleAudioUrl: item.samples?.[0]?.audio,
    }));
    return { voices };
  } catch (err) {
    return { voices: [], error: err instanceof Error ? err.message : 'Failed to query Fish Audio voice catalog' };
  } finally {
    clearTimeout(timer);
  }
}

export async function synthesizeWithFishAudio(params: {
  text: string;
  voiceId: VoiceProfileId;
  voiceProfile?: Partial<VoiceProfile>;
  fishAudioModel?: string;
  speedOverride?: number;
  volumeOverride?: number;
}): Promise<{ audioBuffer: Buffer; contentType: string; referenceId: string }> {
  const apiKey = getFishAudioApiKey();
  if (!apiKey) throw new Error('FISH_AUDIO_NOT_CONFIGURED: Fish Audio API key is not configured.');

  const baseProfile = DEFAULT_VOICE_PROFILES[params.voiceId] ?? DEFAULT_VOICE_PROFILES.american_male;
  const profile: VoiceProfile = {
    ...baseProfile,
    ...(params.voiceProfile ?? {}),
    id: baseProfile.id,
  };
  const referenceId = profile.fishAudioReferenceId?.trim();
  if (!referenceId) {
    throw new Error(`VOICE_REFERENCE_UNMAPPED: Voice profile "${profile.label}" does not have a Fish Audio reference_id mapped yet.`);
  }

  const speed = Math.min(2, Math.max(0.5, params.speedOverride ?? profile.speed ?? 1));
  const linearVol = params.volumeOverride ?? profile.volume ?? 0.95;
  const volumeDb = Math.max(-20, Math.min(20, Math.round((linearVol - 0.85) * 200) / 10));
  const allowedModels = new Set(['s2.1-pro-free', 's2.1-pro', 's2-pro', 'drama-3', 's3-pro']);
  const model = params.fishAudioModel && allowedModels.has(params.fishAudioModel)
    ? params.fishAudioModel
    : 's2.1-pro-free';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);

  const headers = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    Accept: 'audio/mpeg',
    model,
  };

  const fullPayload = {
    text: params.text,
    reference_id: referenceId,
    format: 'mp3',
    mp3_bitrate: 128,
    normalize: true,
    chunk_length: 200,
    latency: 'balanced',
    prosody: { speed, volume: volumeDb, normalize_loudness: true },
  };

  try {
    let response = await fetch('https://api.fish.audio/v1/tts', {
      method: 'POST',
      headers,
      body: JSON.stringify(fullPayload),
      signal: controller.signal,
    });

    // Retry transient upstream failures once with the documented minimal request.
    // This isolates optional prosody/chunking parameters that may fail independently.
    if ([500, 502, 503, 504].includes(response.status)) {
      const firstError = (await response.text().catch(() => '')).slice(0, 300);
      response = await fetch('https://api.fish.audio/v1/tts', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          text: params.text,
          reference_id: referenceId,
          format: 'mp3',
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const retryError = (await response.text().catch(() => '')).slice(0, 300);
        throw new Error(`FISH_AUDIO_HTTP_${response.status}: ${retryError || firstError || 'Fish Audio rejected the synthesis request.'}`);
      }
    } else if (!response.ok) {
      const errTxt = (await response.text().catch(() => '')).slice(0, 300);
      throw new Error(`FISH_AUDIO_HTTP_${response.status}: ${errTxt || 'Fish Audio rejected the synthesis request.'}`);
    }

    const arrayBuffer = await response.arrayBuffer();
    if (!arrayBuffer.byteLength) throw new Error('FISH_AUDIO_EMPTY_AUDIO: Fish Audio returned an empty audio response.');
    return { audioBuffer: Buffer.from(arrayBuffer), contentType: 'audio/mpeg', referenceId };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('FISH_AUDIO_TIMEOUT: Fish Audio did not finish generating speech within 25 seconds.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
