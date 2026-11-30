import React, { useEffect, useState } from 'react';
import { RefreshCw, Volume2, Mic, Trash2 } from 'lucide-react';
import {
  inspectAudioHardware,
  isWebSpeechRecognitionSupported,
  requestExternalMicStream,
  type AudioDeviceSummary,
} from '../services/sttService.ts';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import type {
  AIProviderConfig,
  AppSettings,
  ErrorLogRecord,
  VoiceProfile,
} from '../core/types.ts';

interface DiagnosticsViewProps {
  settings: AppSettings;
  activeVoice: VoiceProfile;
  aiProviders: AIProviderConfig[];
  fishAudioConfigured: boolean;
  dbBackend: string;
  dbHealthy: boolean;
  errorLogs: ErrorLogRecord[];
  onRefreshHardware: (summary: AudioDeviceSummary) => void;
  onRunSpeakerTone: () => Promise<void>;
  onTestVoicePhrase: () => void;
  onClearLogs: () => Promise<void>;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
}

export const DiagnosticsView: React.FC<DiagnosticsViewProps> = ({
  settings,
  activeVoice,
  aiProviders,
  fishAudioConfigured,
  dbBackend,
  dbHealthy,
  errorLogs,
  onRefreshHardware,
  onRunSpeakerTone,
  onTestVoicePhrase,
  onClearLogs,
  onUpdateSettings,
}) => {
  const isOnline = useOnlineStatus();
  const [devices, setDevices] = useState<AudioDeviceSummary>({
    microphones: [],
    speakers: [],
    bluetoothLikelyConnected: false,
    permissionState: 'unknown',
  });
  const [diagMessage, setDiagMessage] = useState<string | null>(null);

  const sttSupported = isWebSpeechRecognitionSupported();
  const activeAi = aiProviders.find((p) => p.provider === settings.activeAiProvider);

  const scanDevices = async () => {
    const summary = await inspectAudioHardware();
    setDevices(summary);
    onRefreshHardware(summary);
  };

  useEffect(() => {
    void scanDevices();
  }, []);

  const handleRequestMic = async () => {
    try {
      const stream = await requestExternalMicStream();
      for (const track of stream.getTracks()) {
        track.stop();
      }
      setDiagMessage('Microphone permission granted and external audio input tested.');
      await scanDevices();
    } catch (err) {
      setDiagMessage(
        err instanceof Error ? err.message : 'Microphone permission denied.'
      );
    }
  };

  return (
    <div className="space-y-5">
      {/* Subsystem Status Matrix */}
      <section className="glass-panel rounded-3xl p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-display text-xl font-semibold text-slate-100">
              Hardware &amp; Pipeline Diagnostics
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              External microphone, Bluetooth audio routing, Fish Audio TTS, AI provider, Cloud Firestore, and Android PWA readiness.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void scanDevices()}
            className="pressable glass-surface inline-flex min-h-[44px] items-center gap-2 rounded-2xl px-4 py-2 text-xs font-medium text-slate-100 hover:bg-white/10 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
            <span>Rescan Devices</span>
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="glass-surface rounded-2xl p-4 text-xs">
            <span className="text-slate-400">Microphone Permission</span>
            <p className="mt-1 font-semibold text-slate-100 capitalize">
              {devices.permissionState} ({devices.microphones.length} input{devices.microphones.length === 1 ? '' : 's'})
            </p>
          </div>

          <div className="glass-surface rounded-2xl p-4 text-xs">
            <span className="text-slate-400">Bluetooth / Audio Output</span>
            <p className="mt-1 font-semibold text-slate-100">
              {devices.bluetoothLikelyConnected
                ? 'Bluetooth Audio Device Detected'
                : 'Managed by Android OS Media Route'}
            </p>
          </div>

          <div className="glass-surface rounded-2xl p-4 text-xs">
            <span className="text-slate-400">Speech Recognition (STT)</span>
            <p className="mt-1 font-semibold text-slate-100">
              {sttSupported ? `Web Speech API Ready (${settings.sttLanguage})` : 'Unavailable — Text Fallback'}
            </p>
          </div>

          <div className="glass-surface rounded-2xl p-4 text-xs">
            <span className="text-slate-400">Speech Output (TTS)</span>
            <p className="mt-1 font-semibold text-slate-100">
              {activeVoice.label} · {fishAudioConfigured && activeVoice.fishAudioReferenceId ? 'Fish Audio' : 'Browser Fallback'}
            </p>
          </div>

          <div className="glass-surface rounded-2xl p-4 text-xs">
            <span className="text-slate-400">AI Engine ({settings.activeAiProvider})</span>
            <p className="mt-1 font-semibold text-slate-100">
              {activeAi?.maskedKey ? `Configured (${activeAi.model})` : 'API Key Missing'}
            </p>
          </div>

          <div className="glass-surface rounded-2xl p-4 text-xs">
            <span className="text-slate-400">Database &amp; Network</span>
            <p className="mt-1 font-semibold text-slate-100">
              {dbHealthy ? dbBackend : 'Firestore Offline'} · {isOnline ? 'Online' : 'Offline'}
            </p>
          </div>
        </div>

        {/* Interactive Hardware Tests */}
        <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-white/10 pt-5">
          <button
            type="button"
            onClick={() => void handleRequestMic()}
            className="pressable glass-surface inline-flex min-h-[44px] items-center gap-2 rounded-2xl px-4 py-2 text-xs font-medium text-slate-100 hover:bg-white/10 whitespace-nowrap shrink-0"
          >
            <Mic className="h-4 w-4 text-cyan-300" aria-hidden="true" />
            <span>Test Microphone</span>
          </button>

          <button
            type="button"
            onClick={() => void onRunSpeakerTone()}
            className="pressable glass-surface inline-flex min-h-[44px] items-center gap-2 rounded-2xl px-4 py-2 text-xs font-medium text-slate-100 hover:bg-white/10 whitespace-nowrap shrink-0"
          >
            <Volume2 className="h-4 w-4 text-cyan-300" aria-hidden="true" />
            <span>Play Chime</span>
          </button>

          <button
            type="button"
            onClick={onTestVoicePhrase}
            className="pressable inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-300 whitespace-nowrap shrink-0"
          >
            <Volume2 className="h-4 w-4" aria-hidden="true" />
            <span>Speak Voice Test</span>
          </button>

          <div className="flex items-center gap-2 sm:ml-auto">
            <label htmlFor="stt-lang" className="text-xs text-slate-400">
              STT Language:
            </label>
            <select
              id="stt-lang"
              value={settings.sttLanguage}
              onChange={(e) => void onUpdateSettings({ sttLanguage: e.target.value })}
              className="glass-input min-h-[44px] rounded-xl px-3 py-1.5 text-xs text-slate-100"
            >
              <option value="en-US">English (US)</option>
              <option value="en-GB">English (UK)</option>
            </select>
          </div>
        </div>

        {diagMessage && (
          <p className="mt-3 text-xs text-cyan-300">{diagMessage}</p>
        )}
      </section>

      {/* Detected Devices & Android Platform Notes */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="glass-panel rounded-3xl p-5">
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Detected Audio Inputs &amp; Outputs
          </h2>
          <div className="mt-3 space-y-3 text-xs">
            <div>
              <span className="font-medium text-slate-300">Microphones:</span>
              {devices.microphones.length === 0 ? (
                <p className="mt-1 text-slate-400">None enumerated yet.</p>
              ) : (
                <ul className="mt-1 space-y-1 text-slate-300">
                  {devices.microphones.map((d, idx) => (
                    <li key={d.deviceId || idx} className="truncate">
                      · {d.label}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <span className="font-medium text-slate-300">Speaker Outputs:</span>
              {devices.speakers.length === 0 ? (
                <p className="mt-1 text-slate-400">
                  Android Chrome hides output device enumeration and routes media directly to the paired Bluetooth A2DP speaker.
                </p>
              ) : (
                <ul className="mt-1 space-y-1 text-slate-300">
                  {devices.speakers.map((d, idx) => (
                    <li key={d.deviceId || idx} className="truncate">
                      · {d.label}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>

        <div className="glass-panel rounded-3xl p-5">
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Android Operation &amp; Native Wrapper Path
          </h2>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-300">
            <li>
              · Pair the external Bluetooth speaker in Android Settings before placing the phone inside the cardboard body so Android routes all Web Audio &amp; SpeechSynthesis output to Bluetooth.
            </li>
            <li>
              · Browser PWAs require one initial screen tap to unlock AudioContext and cannot run unrestricted background mic capture when Android sleeps the screen—keep the screen awake inside the robot or wrap with Capacitor + an Android Foreground Service for unattended operation.
            </li>
            <li>
              · Future robotics servos/LEDs can connect via the <code className="font-mono text-cyan-300">/api/hardware/hook</code> bridge.
            </li>
          </ul>
        </div>
      </section>

      {/* Error Logs */}
      <section className="glass-panel rounded-3xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-sm font-semibold text-slate-100">
            System &amp; Provider Error Logs
          </h2>
          <button
            type="button"
            onClick={() => void onClearLogs()}
            className="pressable glass-surface inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs text-slate-200 hover:bg-white/10"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear Logs</span>
          </button>
        </div>

        {errorLogs.length === 0 ? (
          <p className="mt-4 text-xs text-slate-400">No errors logged.</p>
        ) : (
          <div className="glass-scroll mt-4 max-h-60 space-y-2 overflow-y-auto">
            {errorLogs.map((log) => (
              <div
                key={log.id}
                className="glass-surface flex flex-col gap-1 rounded-2xl px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <span className="font-mono uppercase text-cyan-300">
                    {log.source}
                  </span>
                  <span className="mx-2 text-slate-500">·</span>
                  <span className="text-slate-100">{log.message}</span>
                </div>
                <span className="font-mono text-[11px] tabular-nums text-slate-400 shrink-0">
                  {new Date(log.createdAt).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
