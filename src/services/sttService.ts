export interface AudioDeviceSummary {
  microphones: Array<{ deviceId: string; label: string }>;
  speakers: Array<{ deviceId: string; label: string }>;
  bluetoothLikelyConnected: boolean;
  permissionState: 'granted' | 'denied' | 'prompt' | 'unknown';
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: ((ev: Event) => void) | null;
  onend: ((ev: Event) => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export function isWebSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile|IEMobile|Opera Mini/i.test(navigator.userAgent);
}

export function isAndroidChrome(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent) && /Chrome/i.test(navigator.userAgent);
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
    if (navigator.permissions && navigator.permissions.query) {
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
      .filter((d) => d.kind === 'audioinput')
      .map((d, idx) => ({
        deviceId: d.deviceId,
        label: d.label || `Microphone ${idx + 1} (label hidden until permission granted)`,
      }));

    const speakers = devices
      .filter((d) => d.kind === 'audiooutput')
      .map((d, idx) => ({
        deviceId: d.deviceId,
        label: d.label || `Audio Output ${idx + 1}`,
      }));

    const bluetoothLikelyConnected = [...microphones, ...speakers].some((d) =>
      /\b(bluetooth|bt|a2dp|hands-free|headset|earbuds|speaker|jbl|sony|anker|bose)\b/i.test(
        d.label
      )
    );

    return {
      microphones,
      speakers,
      bluetoothLikelyConnected,
      permissionState,
    };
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
      autoGainControl: true,
    },
  });
}

export interface STTCallbacks {
  onInterim: (text: string) => void;
  onFinal: (text: string, endedAt: number) => void;
  onListeningChange: (listening: boolean) => void;
  onError: (code: string, message: string) => void;
}

export class SpeechRecognitionController {
  private recognition: SpeechRecognitionLike | null = null;
  private activeStream: MediaStream | null = null;
  private suspended = false;
  private keepAlive = false;
  private lang = 'en-US';
  private callbacks: STTCallbacks;
  private silenceTimer: number | null = null;
  private pendingTranscript = '';

  constructor(callbacks: STTCallbacks) {
    this.callbacks = callbacks;
  }

  setLanguage(lang: string) {
    this.lang = lang || 'en-US';
    if (this.recognition) {
      this.recognition.lang = this.lang;
    }
  }

  private clearSilenceTimer() {
    if (this.silenceTimer !== null) {
      window.clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }
  }

  async start(continuousHandsFree = true): Promise<boolean> {
    if (!isWebSpeechRecognitionSupported()) {
      const isMobile = isMobileDevice();
      const isAndroid = isAndroidChrome();
      let msg = 'Web Speech API SpeechRecognition is unavailable in this browser.';
      if (isMobile) {
        msg += ' Falling back to Groq Whisper...';
      } else {
        msg += ' Use the manual text input fallback.';
      }
      this.callbacks.onError('STT_UNSUPPORTED', msg);
      
      // Fallback to Groq Whisper for unsupported browsers
      return await this.startGroqFallback();
    }

    // Android Chrome can lose the transient user activation while a microphone
    // permission promise is pending. Web Speech also manages its own mic capture,
    // so opening a second getUserMedia stream here can interfere with recognition.
    // Call SpeechRecognition.start() directly from the user's tap instead.
    this.keepAlive = continuousHandsFree;
    this.suspended = false;
    
    // Start immediately: Android Chrome requires SpeechRecognition.start()
    // to run during the original user activation from the microphone tap.
    this.startEngine();
    return true;
  }

  private async startGroqFallback(): Promise<boolean> {
    try {
      // Request mic permission
      if (!this.activeStream) {
        this.activeStream = await requestExternalMicStream();
      }
      
      this.callbacks.onListeningChange(true);
      this.callbacks.onError('GROQ_STT_ACTIVE', 'Using Groq Whisper for transcription');
      
      // Record audio chunks
      const mediaRecorder = new MediaRecorder(this.activeStream, {
        mimeType: 'audio/webm;codecs=opus',
      });
      
      const chunks: BlobPart[] = [];
      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      
      mediaRecorder.onstop = async () => {
        this.callbacks.onListeningChange(false);
        const audioBlob = new Blob(chunks, { type: 'audio/webm' });
        try {
          const text = await this.transcribeWithGroq(audioBlob);
          this.callbacks.onFinal(text, performance.now());
        } catch (err) {
          // Error already handled in transcribeWithGroq
        }
      };
      
      mediaRecorder.start(100); // Collect data every 100ms
      
      // Stop after 30 seconds max
      setTimeout(() => {
        if (mediaRecorder.state === 'recording') {
          mediaRecorder.stop();
        }
      }, 30000);
      
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Groq fallback failed';
      this.callbacks.onError('GROQ_STT_FAILED', msg);
      return false;
    }
  }

  private startEngine() {
    if (this.suspended) return;

    const w = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) return;

    if (this.recognition) {
      try {
        this.recognition.abort();
      } catch {
        // ignore
      }
    }

    const rec = new Ctor();
    
    // Mobile-friendly settings
    const isAndroid = isAndroidChrome();
    rec.continuous = !isAndroid; // Android Chrome often fails with continuous=true
    rec.interimResults = true;
    rec.lang = this.lang;
    rec.maxAlternatives = 1;
    
    // Android Chrome needs these settings
    if (isAndroid) {
      (rec as any).interimResults = true;
      (rec as any).continuous = false; // Force single recognition on Android
    }

    rec.onstart = () => {
      this.callbacks.onListeningChange(true);
    };

    rec.onresult = (event: SpeechRecognitionEventLike) => {
      if (this.suspended) return;
      this.clearSilenceTimer();

      let interim = '';
      let finalChunk = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const txt = res[0]?.transcript ?? '';
        if (res.isFinal) {
          finalChunk += ` ${txt}`;
        } else {
          interim += ` ${txt}`;
        }
      }

      if (finalChunk.trim()) {
        this.pendingTranscript = `${this.pendingTranscript} ${finalChunk}`.trim();
        this.callbacks.onInterim(this.pendingTranscript);
        const captured = this.pendingTranscript;
        this.pendingTranscript = '';
        this.callbacks.onFinal(captured, performance.now());
      } else if (interim.trim()) {
        const combined = `${this.pendingTranscript} ${interim}`.trim();
        this.callbacks.onInterim(combined);
        // Pause detection fallback if browser delays isFinal
        this.silenceTimer = window.setTimeout(() => {
          if (combined && !this.suspended) {
            this.pendingTranscript = '';
            this.callbacks.onFinal(combined, performance.now());
          }
        }, 1600);
      }
    };

    rec.onerror = (event: SpeechRecognitionErrorEventLike) => {
      if (event.error === 'aborted' || this.suspended) return;
      if (event.error === 'no-speech') {
        // Normal silence during hands-free listening
        return;
      }
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        this.keepAlive = false;
        const isMobile = isMobileDevice();
        let msg = 'Microphone permission denied.';
        if (isMobile) {
          msg += ' On mobile: Settings → Site permissions → Microphone → Allow.';
        }
        this.callbacks.onError('MIC_PERMISSION_DENIED', msg);
        return;
      }
      if (event.error === 'audio-capture') {
        this.keepAlive = false;
        this.callbacks.onError('MIC_UNAVAILABLE', 'No active microphone detected.');
        return;
      }
      if (event.error === 'network') {
        this.keepAlive = false;
        this.callbacks.onError('STT_NETWORK', 'Network error. Check internet connection.');
        return;
      }
      // Log but don't stop on recoverable errors
      console.warn('[STT] Recognition error:', event.error);
    };

    rec.onend = () => {
      this.clearSilenceTimer();
      this.callbacks.onListeningChange(false);
      
      // On Android Chrome, recognition stops after each utterance - restart immediately
      const isAndroid = isAndroidChrome();
      const restartDelay = isAndroid ? 100 : 260;
      
      if (this.keepAlive && !this.suspended) {
        window.setTimeout(() => {
          if (this.keepAlive && !this.suspended) {
            this.startEngine();
          }
        }, restartDelay);
      }
    };

    this.recognition = rec;
    try {
      rec.start();
    } catch {
      // Ignore already-started race
    }
  }

  /**
   * Half-duplex suspend while ARSEAR speaks through the external Bluetooth speaker.
   */
  suspendForPlayback() {
    this.suspended = true;
    this.clearSilenceTimer();
    this.pendingTranscript = '';
    if (this.recognition) {
      try {
        this.recognition.abort();
      } catch {
        // ignore
      }
    }
    this.callbacks.onListeningChange(false);
  }

  resumeAfterPlayback() {
    if (!this.keepAlive) return;
    this.suspended = false;
    window.setTimeout(() => {
      if (this.keepAlive && !this.suspended) {
        this.startEngine();
      }
    }, 320);
  }

  stop() {
    this.keepAlive = false;
    this.suspended = true;
    this.clearSilenceTimer();
    this.pendingTranscript = '';
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // ignore
      }
      this.recognition = null;
    }
    this.callbacks.onListeningChange(false);
  }

  /**
   * Transcribe audio using Groq Whisper API (fallback for unsupported browsers)
   */
  async transcribeWithGroq(audioBlob: Blob, language = 'en'): Promise<string> {
    try {
      const formData = new FormData();
      formData.append('file', audioBlob, 'audio.webm');
      formData.append('model', 'whisper-large-v3-turbo');
      formData.append('language', language);
      formData.append('response_format', 'json');
      formData.append('temperature', '0');

      const response = await fetch('/api/stt/groq', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const error = await response.json().catch(() => ({ error: 'Unknown error' }));
        throw new Error(error.error || `Groq STT failed: ${response.status}`);
      }

      const data = await response.json() as { text: string };
      return data.text;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Groq transcription failed';
      this.callbacks.onError('GROQ_STT_FAILED', msg);
      throw err;
    }
  }
}
