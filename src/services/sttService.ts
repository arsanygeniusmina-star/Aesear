
export interface AudioDeviceSummary {
  microphones: Array<{ deviceId: string; label: string }>;
  speakers: Array<{ deviceId: string; label: string }>;
  bluetoothLikelyConnected: boolean;
  permissionState: 'granted' | 'denied' | 'prompt' | 'unknown';
}

export interface STTCallbacks {
  onInterim: (text: string) => void;
  onFinal: (text: string, endedAt: number) => void;
  onListeningChange: (listening: boolean) => void;
  onError: (code: string, message: string) => void;
}

export function isGroqWhisperSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const secure = window.isSecureContext || window.location.hostname === 'localhost';
  const mediaDevices = (navigator as unknown as { mediaDevices?: { getUserMedia?: unknown } }).mediaDevices;
  const recorder = (window as unknown as { MediaRecorder?: unknown }).MediaRecorder;
  return Boolean(
    secure &&
    typeof mediaDevices?.getUserMedia === 'function' &&
    typeof recorder === 'function'
  );
}

export async function inspectAudioHardware(): Promise<AudioDeviceSummary> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices) {
    return {
      microphones: [],
      speakers: [],
      bluetoothLikelyConnected: false,
      permissionState: 'unknown',
    };
  }

  let permissionState: AudioDeviceSummary['permissionState'] = 'unknown';
  try {
    if (navigator.permissions?.query) {
      const status = await navigator.permissions.query({
        name: 'microphone' as PermissionName,
      });
      permissionState = status.state;
    }
  } catch {
    permissionState = 'unknown';
  }

  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const microphones = devices
      .filter((device) => device.kind === 'audioinput')
      .map((device, index) => ({
        deviceId: device.deviceId,
        label: device.label || ('Microphone ' + (index + 1) + ' (permission may be needed)'),
      }));
    const speakers = devices
      .filter((device) => device.kind === 'audiooutput')
      .map((device, index) => ({
        deviceId: device.deviceId,
        label: device.label || ('Audio Output ' + (index + 1)),
      }));
    const bluetoothLikelyConnected = [...microphones, ...speakers].some((device) =>
      /\b(bluetooth|bt|a2dp|hands-free|headset|earbuds|speaker|jbl|sony|anker|bose)\b/i.test(device.label)
    );
    return { microphones, speakers, bluetoothLikelyConnected, permissionState };
  } catch {
    return {
      microphones: [],
      speakers: [],
      bluetoothLikelyConnected: false,
      permissionState,
    };
  }
}

export async function requestExternalMicStream(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone capture is not supported in this browser.');
  }
  return navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: false,
    },
  });
}

function selectRecorderMimeType(): string {
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || '';
}

function getAudioExtension(mimeType: string): string {
  if (mimeType.includes('mp4')) return 'mp4';
  if (mimeType.includes('ogg')) return 'ogg';
  return 'webm';
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

/**
 * Captures one utterance at a time, detects the pause after speech, then
 * sends the audio to the private server-side Groq Whisper endpoint.
 */
export class GroqWhisperController {
  private callbacks: STTCallbacks;
  private language = 'en-US';
  private running = false;
  private continuous = false;
  private suspended = false;
  private session = 0;
  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private meterTimer: number | null = null;
  private chunks: Blob[] = [];
  private detectedSpeech = false;
  private discardCurrent = false;
  private recordingStartedAt = 0;
  private lastSpeechAt = 0;
  private speechFramesAboveThreshold = 0;

  constructor(callbacks: STTCallbacks) {
    this.callbacks = callbacks;
  }

  setLanguage(language: string): void {
    this.language = language || 'en-US';
  }

  async start(continuousHandsFree = true): Promise<boolean> {
    if (!isGroqWhisperSupported()) {
      this.callbacks.onError(
        'STT_UNSUPPORTED',
        'Groq Whisper requires HTTPS, microphone permission and MediaRecorder support.'
      );
      return false;
    }

    this.stop(false);
    this.running = true;
    this.continuous = continuousHandsFree;
    this.suspended = false;

    try {
      await this.startRecording();
      return this.running;
    } catch (err) {
      this.running = false;
      this.continuous = false;
      const error = err as DOMException;
      if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') {
        this.callbacks.onError(
          'MIC_PERMISSION_DENIED',
          'Microphone permission was denied. Allow microphone access for this site in Android Chrome settings.'
        );
      } else if (error?.name === 'NotFoundError') {
        this.callbacks.onError('MIC_UNAVAILABLE', 'No microphone was found on this device.');
      } else {
        this.callbacks.onError(
          'MIC_UNAVAILABLE',
          err instanceof Error ? err.message : 'Unable to start microphone recording.'
        );
      }
      this.callbacks.onListeningChange(false);
      return false;
    }
  }

  private async startRecording(): Promise<void> {
    if (!this.running || this.suspended || this.recorder) return;
    const sessionId = ++this.session;
    const stream = await requestExternalMicStream();

    if (!this.running || this.suspended || sessionId !== this.session) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    this.stream = stream;
    this.chunks = [];
    this.detectedSpeech = false;
    this.discardCurrent = false;
    this.recordingStartedAt = performance.now();
    this.lastSpeechAt = this.recordingStartedAt;
    this.speechFramesAboveThreshold = 0;

    const mimeType = selectRecorderMimeType();
    const recorder = mimeType
      ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 64000 })
      : new MediaRecorder(stream);
    this.recorder = recorder;

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) this.chunks.push(event.data);
    };

    recorder.onerror = () => {
      if (sessionId !== this.session) return;
      this.callbacks.onError('STT_RECORDING_FAILED', 'The microphone recorder stopped unexpectedly.');
      this.stop();
    };

    recorder.onstop = () => {
      const actualMime = recorder.mimeType || mimeType || 'audio/webm';
      const clip = new Blob(this.chunks, { type: actualMime });
      const isCurrentSession = sessionId === this.session;
      const shouldTranscribe =
        isCurrentSession &&
        this.running &&
        !this.suspended &&
        !this.discardCurrent &&
        this.detectedSpeech &&
        clip.size > 1200;

      this.releaseCapture(recorder);
      this.callbacks.onListeningChange(false);

      if (!isCurrentSession) {
        if (this.running && this.continuous && !this.suspended) {
          this.scheduleRestart(this.session);
        }
        return;
      }

      if (shouldTranscribe) {
        void this.transcribe(clip, sessionId);
      } else if (this.running && this.continuous && !this.suspended) {
        this.scheduleRestart(sessionId);
      } else if (!this.continuous) {
        this.running = false;
      }
    };

    recorder.start(250);
    this.callbacks.onListeningChange(true);
    this.startSilenceDetection(sessionId, stream);
  }

  private startSilenceDetection(sessionId: number, stream: MediaStream): void {
    let analyser: AnalyserNode | null = null;

    try {
      const AudioContextCtor =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioContextCtor) {
        this.audioContext = new AudioContextCtor();
        const source = this.audioContext.createMediaStreamSource(stream);
        analyser = this.audioContext.createAnalyser();
        analyser.fftSize = 1024;
        source.connect(analyser);
        this.analyser = analyser;
        if (this.audioContext.state === 'suspended') {
          void this.audioContext.resume().catch(() => undefined);
        }
      }
    } catch {
      // The independent watchdog below still enforces a recording time limit.
      analyser = null;
      this.analyser = null;
    }

    const samples = analyser ? new Uint8Array(analyser.fftSize) : null;
    this.meterTimer = window.setInterval(() => {
      if (!this.recorder || sessionId !== this.session) return;
      const now = performance.now();
      const elapsed = now - this.recordingStartedAt;

      if (analyser && samples) {
        analyser.getByteTimeDomainData(samples);
        let sumSquares = 0;
        for (let index = 0; index < samples.length; index += 1) {
          const centered = (samples[index] - 128) / 128;
          sumSquares += centered * centered;
        }
        const rms = Math.sqrt(sumSquares / samples.length);
        // Ignore quiet room noise and require sustained energy before treating
        // a sound as speech. This prevents taps, fans and tiny mic fluctuations
        // from triggering a Whisper request.
        if (rms > 0.025) {
          this.speechFramesAboveThreshold += 1;
          if (this.speechFramesAboveThreshold >= 3) {
            this.detectedSpeech = true;
            this.lastSpeechAt = now;
          }
        } else {
          this.speechFramesAboveThreshold = 0;
        }
      }

      if (this.detectedSpeech && now - this.lastSpeechAt > 850) {
        this.stopCurrentRecording(false);
      } else if (!this.detectedSpeech && elapsed > 10000) {
        this.stopCurrentRecording(true);
      } else if (elapsed > 25000) {
        // Hard stop even when Web Audio analysis is unavailable.
        this.stopCurrentRecording(false);
      }
    }, 120);
  }

  private stopCurrentRecording(discard: boolean): void {
    this.discardCurrent = discard;
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.recorder.stop();
      } catch {
        this.releaseCapture(this.recorder);
      }
    } else {
      this.releaseCapture(this.recorder);
    }
  }

  private releaseCapture(expectedRecorder: MediaRecorder | null): void {
    if (this.meterTimer !== null) {
      window.clearInterval(this.meterTimer);
      this.meterTimer = null;
    }
    this.analyser?.disconnect();
    this.analyser = null;
    if (this.audioContext) {
      void this.audioContext.close().catch(() => undefined);
      this.audioContext = null;
    }
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    if (!expectedRecorder || this.recorder === expectedRecorder) {
      this.recorder = null;
      this.chunks = [];
    }
  }

  private scheduleRestart(sessionId: number): void {
    window.setTimeout(() => {
      if (this.running && this.continuous && !this.suspended && sessionId === this.session) {
        void this.startRecording().catch((err) => {
          this.callbacks.onError(
            'MIC_UNAVAILABLE',
            err instanceof Error ? err.message : 'Unable to restart microphone recording.'
          );
          this.stop();
        });
      }
    }, 300);
  }

  private async transcribe(blob: Blob, sessionId: number): Promise<void> {
    try {
      const audio = await blobToBase64(blob);
      const language = this.language.toLowerCase().startsWith('en')
        ? 'en'
        : /^[a-z]{2}$/i.test(this.language)
          ? this.language.toLowerCase()
          : undefined;

      const response = await fetch('/api/stt/groq', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audio,
          mimeType: blob.type || 'audio/webm',
          fileName: 'arsear-utterance.' + getAudioExtension(blob.type),
          model: 'whisper-large-v3-turbo',
          language,
        }),
      });

      const result = await response.json().catch(() => ({})) as {
        text?: string;
        error?: string;
        code?: string;
      };
      if (!response.ok) {
        const code = result.code || 'STT_TRANSCRIPTION_FAILED';
        this.callbacks.onError(code, result.error || ('Groq Whisper returned HTTP ' + response.status + '.'));
        if (code === 'STT_CONFIG_MISSING' || response.status === 401 || response.status === 403) {
          this.stop();
        } else if (this.running && this.continuous && !this.suspended && sessionId === this.session) {
          this.scheduleRestart(sessionId);
        }
        return;
      }

      if (sessionId !== this.session || !this.running || this.suspended) return;
      const transcript = (result.text || '').trim();
      if (transcript) {
        this.callbacks.onInterim(transcript);
        this.callbacks.onFinal(transcript, performance.now());
      } else if (this.running && this.continuous && !this.suspended) {
        this.scheduleRestart(sessionId);
      } else {
        this.running = false;
      }
    } catch (err) {
      if (sessionId !== this.session || !this.running) return;
      this.callbacks.onError(
        'STT_NETWORK',
        err instanceof Error ? err.message : 'Unable to reach Groq Whisper.'
      );
      if (this.continuous && !this.suspended) {
        this.scheduleRestart(sessionId);
      } else {
        this.running = false;
      }
    }
  }

  suspendForPlayback(): void {
    this.suspended = true;
    this.session += 1;
    this.discardCurrent = true;
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.recorder.stop();
      } catch {
        this.releaseCapture(this.recorder);
      }
    } else {
      this.releaseCapture(this.recorder);
    }
    this.callbacks.onListeningChange(false);
  }

  resumeAfterPlayback(): void {
    if (!this.running) return;
    this.suspended = false;
    if (this.recorder) return;
    void this.startRecording().catch((err) => {
      this.callbacks.onError(
        'MIC_UNAVAILABLE',
        err instanceof Error ? err.message : 'Unable to resume microphone recording.'
      );
      this.stop();
    });
  }

  stop(notify = true): void {
    this.running = false;
    this.continuous = false;
    this.suspended = true;
    this.session += 1;
    this.discardCurrent = true;
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.recorder.stop();
      } catch {
        this.releaseCapture(this.recorder);
      }
    } else {
      this.releaseCapture(this.recorder);
    }
    if (notify) this.callbacks.onListeningChange(false);
  }
}
