import type { VoiceProfile } from '../core/types.ts';
import { sanitizeForSpeech } from '../core/speechSanitizer.ts';

export interface SpeakOptions {
  text: string;
  voiceProfile: VoiceProfile;
  fishAudioModel?: string;
  speed: number;
  volume: number;
  cardboardEqEnabled: boolean;
  ttsFallbackEnabled: boolean;
  onStart?: (engine: 'fish_audio' | 'browser_speech', firstAudioAt: number) => void;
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

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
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

  private pickBrowserVoice(profile: VoiceProfile): SpeechSynthesisVoice | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices();
    if (voices.length === 0) return null;

    const langPrefix = profile.langCode.toLowerCase();
    const matchingLang = voices.filter((v) =>
      v.lang.toLowerCase().startsWith(langPrefix)
    );
    const pool =
      matchingLang.length > 0
        ? matchingLang
        : voices.filter((v) => v.lang.toLowerCase().startsWith('en'));

    if (pool.length === 0) return voices[0];

    // Comprehensive gender hints for US and UK voices across browsers
    const maleHints = /\b(male|man|daniel|george|ryan|arthur|david|mark|alex|guy|oliver|thomas|brian|andrew|harry|alfie|archie|jack|jacob|noah|ethan|liam|logan|lucas|mason|owen|sebastian|brandon|christian|connor|cameron|carter|caleb|chase|colin|craig|derek|dominic|dylan|edward|eli|evan|francis|gabriel|gavin|grant|gregory|harrison|henry|ian|isaac|jack|james|jason|jeremy|jordan|justin|kevin|kyle|luke|mason|matthew|nathan|nicholas|nolan|owen|parker|peter|philip|richard|robert|ryan|samuel|sean|sebastian|simon|stephen|thomas|tyler|vincent|william|wyatt|zachary)\b/i;
    
    const femaleHints = /\b(female|woman|libby|sonia|samantha|victoria|kate|emma|serena|aria|jenny|ava|zoe|chloe|grace|lily|olivia|amelia|isla|mia|sophie|isabella|chloe|grace|lily|olivia|amelia|isla|mia|sophie|isabella|abigail|addison|alexandra|alice|allison|amanda|andrea|angela|anna|ashley|audrey|autumn|bailey|brooklyn|camila|caroline|chloe|claire|daisy|delilah|elena|elizabeth|ella|emily|eva|evelyn|faith|gabriella|gianna|grace|hannah|harper|hazel|ivy|jasmine|josephine|julia|kennedy|kylie|layla|leah|lillian|luce|luna|lydia|madeline|maria|melanie|melody|mia|mila|naomi|natalie|nora|olivia|paisley|peyton|piper|quinn|reagan|riley|ruby|sadie|savannah|scarlett|serenity|skylar|sofia|stella|summer|taylor|valentina|victoria|vivian|willow|zoey)\b/i;

    const gendered = pool.find((v) => {
      const name = v.name.toLowerCase();
      if (profile.gender === 'male') {
        return maleHints.test(v.name);
      } else {
        return femaleHints.test(v.name);
      }
    });
    
    if (gendered) return gendered;
    
    // Fallback: use voice URI patterns for common browser voices
    const fallbackByURI = pool.find((v) => {
      const uri = v.voiceURI?.toLowerCase() || '';
      const name = v.name.toLowerCase();
      const lang = v.lang.toLowerCase();
      
      if (profile.gender === 'male') {
        // US male voice patterns
        if (lang.startsWith('en-us') || lang.startsWith('en-us')) {
          if (uri.includes('male') || uri.includes('man') || name.includes('male') || 
              name.includes('daniel') || name.includes('alex') || name.includes('david') ||
              name.includes('mark') || name.includes('ryan') || name.includes('thomas') ||
              name.includes('microsoft david') || name.includes('google us english') ||
              name.includes('alex') || name.includes('tom') || name.includes('speech'))
            return true;
        }
        // UK male
        if (lang.startsWith('en-gb')) {
          if (uri.includes('male') || uri.includes('man') || name.includes('brian') ||
              name.includes('george') || name.includes('harry') || name.includes('arthur') ||
              name.includes('google uk english male') || name.includes('microsoft george'))
            return true;
        }
      } else {
        // US female
        if (lang.startsWith('en-us') || lang.startsWith('en-us')) {
          if (uri.includes('female') || uri.includes('woman') || name.includes('female') ||
              name.includes('samantha') || name.includes('victoria') || name.includes('kate') ||
              name.includes('zoe') || name.includes('susan') || name.includes('zira') ||
              name.includes('microsoft zira') || name.includes('google us english') ||
              name.includes('samantha') || name.includes('allison'))
            return true;
        }
        // UK female
        if (lang.startsWith('en-gb')) {
          if (uri.includes('female') || uri.includes('woman') || name.includes('hazel') ||
              name.includes('susan') || name.includes('libby') || name.includes('emma') ||
              name.includes('google uk english female') || name.includes('microsoft hazel'))
            return true;
        }
      }
      return false;
    });
    
    if (fallbackByURI) return fallbackByURI;
    
    // Last resort: pick by lang code and gender position in pool
    const genderIndex = profile.gender === 'male' ? 0 : Math.min(1, pool.length - 1);
    return pool[genderIndex] || pool[0];
  }

  private speakWithBrowserFallback(options: SpeakOptions): Promise<void> {
    return new Promise((resolve, reject) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        reject(new Error('Browser speechSynthesis is unavailable.'));
        return;
      }

      const cleanText = sanitizeForSpeech(options.text);
      if (!cleanText) {
        resolve();
        return;
      }

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(cleanText);
      const selectedVoice = this.pickBrowserVoice(options.voiceProfile);
      if (selectedVoice) {
        utterance.voice = selectedVoice;
      }
      utterance.lang = options.voiceProfile.langCode;
      utterance.rate = Math.min(1.6, Math.max(0.6, options.speed));
      utterance.pitch = options.voiceProfile.pitch;
      utterance.volume = Math.min(1.0, Math.max(0.05, options.volume));

      this.speaking = true;
      let started = false;
      let finished = false;
      const estimatedDurationMs = Math.min(25000, Math.max(2500, cleanText.length * 85));

      const finishCleanly = () => {
        if (finished) return;
        finished = true;
        window.clearTimeout(safetyTimer);
        this.speaking = false;
        options.onEnd?.();
        resolve();
      };

      const safetyTimer = window.setTimeout(() => {
        finishCleanly();
      }, estimatedDurationMs);

      utterance.onstart = () => {
        started = true;
        options.onStart?.('browser_speech', performance.now());
      };

      utterance.onend = () => {
        finishCleanly();
      };

      utterance.onerror = (ev) => {
        if (this.aborted || ev.error === 'interrupted' || ev.error === 'canceled') {
          finishCleanly();
          return;
        }
        window.clearTimeout(safetyTimer);
        finished = true;
        this.speaking = false;
        const msg = `Browser speech synthesis error: ${ev.error}`;
        options.onError?.(msg);
        options.onEnd?.();
        reject(new Error(msg));
      };

      window.speechSynthesis.speak(utterance);

      // Guard if onstart doesn't fire immediately in some mobile/headless browsers
      window.setTimeout(() => {
        if (!started && this.speaking && !this.aborted && !finished) {
          options.onStart?.('browser_speech', performance.now());
        }
      }, 150);
    });
  }

  async speak(options: SpeakOptions): Promise<'fish_audio' | 'browser_speech' | 'none'> {
    this.stop();
    this.aborted = false;
    this.lastSpeakOptions = options;

    const cleanText = sanitizeForSpeech(options.text);
    if (!cleanText) {
      options.onEnd?.();
      return 'none';
    }

    // Attempt Fish Audio first when profile uses Fish Audio and has reference_id
    if (
      options.voiceProfile.provider === 'fish_audio' &&
      options.voiceProfile.fishAudioReferenceId
    ) {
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

        if (res.ok) {
          const buffer = await res.arrayBuffer();
          this.lastAudioBuffer = buffer.slice(0);
          if (!this.aborted) {
            options.onStart?.('fish_audio', performance.now());
            await this.playDecodedBuffer(
              buffer,
              options.volume,
              options.cardboardEqEnabled,
              () => options.onEnd?.()
            );
            return 'fish_audio';
          }
          return 'none';
        }

        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        if (!options.ttsFallbackEnabled) {
          throw new Error(errData.error || `TTS HTTP ${res.status}`);
        }
      } catch (err) {
        if (!options.ttsFallbackEnabled) {
          const msg = err instanceof Error ? err.message : 'Fish Audio TTS failed';
          options.onError?.(msg);
          options.onEnd?.();
          return 'none';
        }
      }
    }

    // Fallback to Browser SpeechSynthesis
    if (options.ttsFallbackEnabled) {
      await this.speakWithBrowserFallback(options);
      return 'browser_speech';
    }

    options.onError?.('No TTS provider available for playback.');
    options.onEnd?.();
    return 'none';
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
