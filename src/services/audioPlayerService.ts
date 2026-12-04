import type { VoiceProfile } from '../core/types.ts';
import { sanitizeForSpeech } from '../core/speechSanitizer.ts';

export interface SpeakOptions {
  text: string;
  voiceProfile: VoiceProfile;
  fishAudioModel?: string;
  speed: number;
  volume: number;
  cardboardEqEnabled: boolean;
  onStart?: (engine: 'fish_audio', firstAudioAt: number) => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
}

class AudioPlayerEngine {
  private audioCtx: AudioContext | null = null;
  private activeSource: AudioBufferSourceNode | null = null;
  private activeGain: GainNode | null = null;
  private lastAudioBuffer: ArrayBuffer | null = null;
  private lastSpeakOptions: SpeakOptions | null = null;
  private speaking = false;
  private aborted = false;

  private ensureAudioContext(): AudioContext {
    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new Ctx();
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  isSpeaking(): boolean {
    return this.speaking;
  }

  stop(): void {
    this.aborted = true;
    this.speaking = false;

    if (this.activeSource) {
      try {
        this.activeSource.stop();
      } catch {
        // ignore
      }
      this.activeSource.disconnect();
      this.activeSource = null;
    }

  }

  async unlockAudio(): Promise<void> {
    try {
      const ctx = this.ensureAudioContext();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
    } catch {
      // Ignore if called before user gesture
    }
  }

  async playDiagnosticTone(): Promise<void> {
    const ctx = this.ensureAudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, ctx.currentTime);
    osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.38);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
  }

  private async playDecodedBuffer(
    rawBuffer: ArrayBuffer,
    volume: number,
    cardboardEqEnabled: boolean,
    onEnded: () => void
  ): Promise<void> {
    const ctx = this.ensureAudioContext();
    const copy = rawBuffer.slice(0);
    const decoded = await ctx.decodeAudioData(copy);

    if (this.aborted) {
      onEnded();
      return;
    }

    const source = ctx.createBufferSource();
    source.buffer = decoded;

    const gain = ctx.createGain();
    gain.gain.value = Math.min(1.2, Math.max(0.05, volume));
    this.activeGain = gain;

    if (cardboardEqEnabled) {
      // High-pass at 130Hz reduces muffled cardboard box resonance;
      // peaking +3.5dB around 2.8kHz enhances vocal intelligibility;
      // compressor avoids Bluetooth speaker clipping.
      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 130;

      const presence = ctx.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.value = 2800;
      presence.Q.value = 1.1;
      presence.gain.value = 3.5;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.ratio.value = 3.5;

      source.connect(highpass);
      highpass.connect(presence);
      presence.connect(compressor);
      compressor.connect(gain);
      gain.connect(ctx.destination);
    } else {
      source.connect(gain);
      gain.connect(ctx.destination);
    }

    this.activeSource = source;
    this.speaking = true;

    await new Promise<void>((resolve) => {
      source.onended = () => {
        this.speaking = false;
        this.activeSource = null;
        resolve();
      };
      source.start(0);
    });

    onEnded();
  }

  async speak(options: SpeakOptions): Promise<'fish_audio' | 'none'> {
    this.stop();
    this.aborted = false;
    this.lastSpeakOptions = options;

    const sanitizedText = sanitizeForSpeech(options.text);
    // Fish Audio treats periods and question marks as long sentence boundaries.
    // Use comma-length internal pauses for a more continuous spoken delivery,
    // while retaining a final stop at the end of the utterance.
    // Convert sentence-ending punctuation to short comma pauses. Each streamed
    // chunk is synthesized separately, so a final period on every chunk makes
    // Fish Audio insert a long silence before the next chunk plays.
    const cleanText = sanitizedText
      .replace(/([.!?])(["')\]]*)\s+(?=\S)/g, ', ')
      .replace(/[,;:!?]+$/g, '')
      .replace(/\s*,\s*,+/g, ',')
      .trim();
    if (!cleanText) {
      options.onEnd?.();
      return 'none';
    }

    if (!options.voiceProfile.fishAudioReferenceId) {
      options.onError?.('The selected voice has no Fish Audio reference ID.');
      options.onEnd?.();
      return 'none';
    }

    try {
      const res = await fetch('/api/tts/synthesize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: cleanText,
          voiceId: options.voiceProfile.id,
          voiceProfile: options.voiceProfile,
          fishAudioModel: options.fishAudioModel,
          speed: options.speed,
          volume: options.volume,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({})) as { error?: string };
        throw new Error(errData.error || ('Fish Audio TTS HTTP ' + res.status));
      }

      const buffer = await res.arrayBuffer();
      this.lastAudioBuffer = buffer.slice(0);
      if (this.aborted) return 'none';

      options.onStart?.('fish_audio', performance.now());
      await this.playDecodedBuffer(
        buffer,
        options.volume,
        options.cardboardEqEnabled,
        () => options.onEnd?.()
      );
      return 'fish_audio';
    } catch (err) {
      if (this.aborted) return 'none';
      const message = err instanceof Error ? err.message : 'Fish Audio TTS failed.';
      options.onError?.(message);
      options.onEnd?.();
      return 'none';
    }
  }

  async replayLast(): Promise<boolean> {
    if (this.lastAudioBuffer && this.lastSpeakOptions) {
      this.stop();
      this.aborted = false;
      this.lastSpeakOptions.onStart?.('fish_audio', performance.now());
      await this.playDecodedBuffer(
        this.lastAudioBuffer,
        this.lastSpeakOptions.volume,
        this.lastSpeakOptions.cardboardEqEnabled,
        () => this.lastSpeakOptions?.onEnd?.()
      );
      return true;
    }
    if (this.lastSpeakOptions) {
      await this.speak(this.lastSpeakOptions);
      return true;
    }
    return false;
  }

  updateLiveVolume(volume: number) {
    if (this.activeGain && this.audioCtx) {
      this.activeGain.gain.setTargetAtTime(
        Math.min(1.2, Math.max(0.05, volume)),
        this.audioCtx.currentTime,
        0.04
      );
    }
  }
}

export const audioPlayer = new AudioPlayerEngine();
