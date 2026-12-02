import React, { useEffect, useState, useRef } from 'react';
import { motion } from 'motion/react';
import { RefreshCw, Volume2, Mic, Trash2, CheckCircle2, AlertCircle, MicOff, Play } from 'lucide-react';
import {
  inspectAudioHardware,
  isGroqWhisperSupported,
  requestExternalMicStream,
  type AudioDeviceSummary,
} from '../services/sttService.ts';
import { GroqWhisperController } from '../services/sttService.ts';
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
  groqConfigured: boolean;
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
  groqConfigured,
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
  const [scanning, setScanning] = useState(false);
  const [sttTesting, setSttTesting] = useState(false);
  const [sttResult, setSttResult] = useState<{ text: string; isFinal: boolean } | null>(null);
  const sttControllerRef = useRef<GroqWhisperController | null>(null);

  const sttSupported = isGroqWhisperSupported();
  const activeAi = aiProviders.find((p) => p.provider === settings.activeAiProvider);

  const scanDevices = async () => {
    setScanning(true);
    const summary = await inspectAudioHardware();
    setDevices(summary);
    onRefreshHardware(summary);
    setScanning(false);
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

  const handleSttTest = () => {
    if (!sttSupported) {
      setDiagMessage('Groq Whisper voice capture is not supported in this browser.');
      return;
    }
    if (sttTesting) {
      // Stop test
      sttControllerRef.current?.stop();
      setSttTesting(false);
      setSttResult(null);
      return;
    }

    // Start test
    setSttTesting(true);
    setSttResult(null);
    setDiagMessage('STT test started — speak now...');

    const controller = new GroqWhisperController({
      onInterim: (text) => {
        setSttResult({ text, isFinal: false });
      },
      onFinal: (text) => {
        setSttResult({ text, isFinal: true });
        setDiagMessage(`STT final: "${text}"`);
        setSttTesting(false);
      },
      onListeningChange: (listening) => {
        if (!listening && sttTesting) {
          setSttTesting(false);
        }
      },
      onError: (code, msg) => {
        setDiagMessage(`STT error (${code}): ${msg}`);
        setSttTesting(false);
      },
    });

    sttControllerRef.current = controller;
    controller.start(false).catch(() => {
      setSttTesting(false);
    });
  };

  const statusItems = [
    {
      label: 'Microphone Permission',
      value: `${devices.permissionState} (${devices.microphones.length} input${devices.microphones.length === 1 ? '' : 's'})`,
      icon: Mic,
      status: devices.permissionState === 'granted' ? 'ok' : 'warn',
    },
    {
      label: 'Bluetooth / Audio Output',
      value: devices.bluetoothLikelyConnected
        ? 'Bluetooth Audio Device Detected'
        : 'Managed by Android OS Media Route',
      icon: Volume2,
      status: devices.bluetoothLikelyConnected ? 'ok' : 'info',
    },
    {
      label: 'Speech Recognition (STT)',
      value: groqConfigured ? (sttSupported ? `Groq Whisper ready (${settings.sttLanguage})` : 'Microphone capture unavailable') : 'GROQ_API_KEY missing',
      icon: Mic,
      status: groqConfigured && sttSupported ? 'ok' : 'warn',
    },
    {
      label: 'Speech Output (TTS)',
      value: `${activeVoice.label} · ${fishAudioConfigured && activeVoice.fishAudioReferenceId ? 'Fish Audio' : 'Fish Audio key missing'}`,
      icon: Volume2,
      status: fishAudioConfigured ? 'ok' : 'warn',
    },
    {
      label: `AI Engine (${settings.activeAiProvider})`,
      value: activeAi?.maskedKey ? `Configured (${activeAi.model})` : 'API Key Missing',
      icon: AlertCircle,
      status: activeAi?.maskedKey ? 'ok' : 'error',
    },
    {
      label: 'Database & Network',
      value: `${dbHealthy ? dbBackend : 'Firestore Offline'} · ${isOnline ? 'Online' : 'Offline'}`,
      icon: CheckCircle2,
      status: dbHealthy && isOnline ? 'ok' : 'warn',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Subsystem Status Matrix */}
      <motion.section
        className="glass-panel rounded-3xl p-5 sm:p-6"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 400, damping: 35 }}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-display text-xl font-semibold text-slate-100">
              Hardware & Pipeline Diagnostics
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              External microphone, Bluetooth audio routing, Fish Audio TTS, AI provider, Cloud Firestore, and Android PWA readiness.
            </p>
          </div>
          <motion.button
            type="button"
            onClick={() => void scanDevices()}
            disabled={scanning}
            className="pressable glass-surface inline-flex min-h-[44px] items-center gap-2 rounded-2xl px-4 py-2 text-xs font-medium text-slate-100 hover:bg-white/10 whitespace-nowrap shrink-0"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-cyan-300 ${scanning ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{scanning ? 'Scanning...' : 'Rescan Devices'}</span>
          </motion.button>
        </div>

        <motion.div
          className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ staggerChildren: 0.04, delayChildren: 0.1 }}
        >
          {statusItems.map((item, idx) => (
            <motion.div
              key={item.label}
              className="glass-surface rounded-2xl p-4 text-xs"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 400, damping: 35 }}
              whileHover={{ y: -2 }}
            >
              <div className="flex items-center gap-2">
                <item.icon className={`h-4 w-4 ${
                  item.status === 'ok' ? 'text-emerald-300' :
                  item.status === 'warn' ? 'text-amber-300' :
                  item.status === 'error' ? 'text-rose-300' :
                  'text-cyan-300'
                }`} aria-hidden="true" />
                <span className="text-slate-400">{item.label}</span>
              </div>
              <p className="mt-1 font-semibold text-slate-100">{item.value}</p>
            </motion.div>
          ))}
        </motion.div>

        {/* Interactive Hardware Tests */}
        <motion.div
          className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-white/10 pt-5"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2, type: 'spring', stiffness: 400, damping: 35 }}
        >
          <motion.button
            type="button"
            onClick={() => void handleRequestMic()}
            className="pressable glass-surface inline-flex min-h-[44px] items-center gap-2 rounded-2xl px-4 py-2 text-xs font-medium text-slate-100 hover:bg-white/10 whitespace-nowrap shrink-0"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
          >
            <Mic className="h-4 w-4 text-cyan-300" aria-hidden="true" />
            <span>Test Microphone</span>
          </motion.button>

          <motion.button
            type="button"
            onClick={handleSttTest}
            disabled={!sttSupported}
            className={`pressable inline-flex min-h-[44px] items-center gap-2 rounded-2xl px-4 py-2 text-xs font-medium whitespace-nowrap shrink-0 ${
              sttTesting ? 'bg-amber-500 text-white' : 'bg-emerald-500 text-white'
            }`}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
          >
            {sttTesting ? (
              <>
                <MicOff className="h-4 w-4" aria-hidden="true" />
                <span>Stop STT Test</span>
              </>
            ) : (
              <>
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>Live STT Test</span>
              </>
            )}
          </motion.button>

          <motion.button
            type="button"
            onClick={() => void onRunSpeakerTone()}
            className="pressable glass-surface inline-flex min-h-[44px] items-center gap-2 rounded-2xl px-4 py-2 text-xs font-medium text-slate-100 hover:bg-white/10 whitespace-nowrap shrink-0"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
          >
            <Volume2 className="h-4 w-4 text-cyan-300" aria-hidden="true" />
            <span>Play Chime</span>
          </motion.button>

          <motion.button
            type="button"
            onClick={onTestVoicePhrase}
            className="pressable inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-300 whitespace-nowrap shrink-0"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
          >
            <Volume2 className="h-4 w-4" aria-hidden="true" />
            <span>Speak Voice Test</span>
          </motion.button>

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
              <option value="ar">Arabic</option>
            </select>
          </div>
        </motion.div>

        {diagMessage && (
          <motion.p
            className="mt-3 text-xs text-cyan-300"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
          >
            {diagMessage}
          </motion.p>
        )}

        {sttResult && (
          <motion.div
            className="mt-3 p-3 rounded-2xl bg-emerald-500/15 border border-emerald-400/30"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <div className="flex items-center gap-2 text-xs mb-1">
              <span className={`w-2 h-2 rounded-full ${sttResult.isFinal ? 'bg-emerald-300' : 'bg-amber-300 animate-pulse'}`} />
              <span className="font-medium text-emerald-200">
                {sttResult.isFinal ? 'Final' : 'Interim'}
              </span>
            </div>
            <p className="text-xs text-emerald-100 font-mono whitespace-pre-wrap">{sttResult.text}</p>
          </motion.div>
        )}
      </motion.section>

      {/* Detected Devices & Android Platform Notes */}
      <motion.section
        className="grid grid-cols-1 gap-5 lg:grid-cols-2"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.1 }}
      >
        <motion.div
          className="glass-panel rounded-3xl p-5"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 400, damping: 35 }}
        >
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Detected Audio Inputs & Outputs
          </h2>
          <div className="mt-3 space-y-3 text-xs">
            <div>
              <span className="font-medium text-slate-300">Microphones:</span>
              {devices.microphones.length === 0 ? (
                <motion.p
                  className="mt-1 text-slate-400"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                >
                  None enumerated yet.
                </motion.p>
              ) : (
                <motion.ul
                  className="mt-1 space-y-1 text-slate-300"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                >
                  {devices.microphones.map((d, idx) => (
                    <motion.li
                      key={d.deviceId || idx}
                      className="truncate"
                      initial={{ opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: idx * 0.04 }}
                    >
                      · {d.label}
                    </motion.li>
                  ))}
                </motion.ul>
              )}
            </div>
            <div>
              <span className="font-medium text-slate-300">Speaker Outputs:</span>
              {devices.speakers.length === 0 ? (
                <motion.p
                  className="mt-1 text-slate-400"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                >
                  Android Chrome hides output device enumeration and routes media directly to the paired Bluetooth A2DP speaker.
                </motion.p>
              ) : (
                <motion.ul
                  className="mt-1 space-y-1 text-slate-300"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                >
                  {devices.speakers.map((d, idx) => (
                    <motion.li
                      key={d.deviceId || idx}
                      className="truncate"
                      initial={{ opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: idx * 0.04 }}
                    >
                      · {d.label}
                    </motion.li>
                  ))}
                </motion.ul>
              )}
            </div>
          </div>
        </motion.div>

        <motion.div
          className="glass-panel rounded-3xl p-5"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 400, damping: 35, delay: 0.05 }}
        >
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Android Operation & Native Wrapper Path
          </h2>
          <motion.ul
            className="mt-3 space-y-2 text-xs leading-relaxed text-slate-300"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ staggerChildren: 0.05, delayChildren: 0.1 }}
          >
            <motion.li
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
            >
              · Pair the external Bluetooth speaker in Android Settings before placing the phone inside the cardboard body so Android routes Fish Audio playback to Bluetooth.
            </motion.li>
            <motion.li
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
            >
              · Browser PWAs require one initial screen tap to unlock AudioContext and cannot run unrestricted background mic capture when Android sleeps the screen—keep the screen awake inside the robot or wrap with Capacitor + an Android Foreground Service for unattended operation.
            </motion.li>
            <motion.li
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
            >
              · Future robotics servos/LEDs can connect via the{" "}
              <code className="font-mono text-cyan-300">/api/hardware/hook</code>{" "}
              bridge.
            </motion.li>
          </motion.ul>
        </motion.div>
      </motion.section>

      {/* Error Logs */}
      <motion.section
        className="glass-panel rounded-3xl p-5 sm:p-6"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 400, damping: 35, delay: 0.15 }}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-sm font-semibold text-slate-100">
            System & Provider Error Logs
          </h2>
          <motion.button
            type="button"
            onClick={() => void onClearLogs()}
            className="pressable glass-surface inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs text-slate-200 hover:bg-white/10"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear Logs</span>
          </motion.button>
        </div>

        {errorLogs.length === 0 ? (
          <motion.p
            className="mt-4 text-xs text-slate-400"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
          >
            No errors logged.
          </motion.p>
        ) : (
          <motion.div
            className="glass-scroll mt-4 max-h-60 space-y-2 overflow-y-auto"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
          >
            {errorLogs.map((log) => (
              <motion.div
                key={log.id}
                className="glass-surface flex flex-col gap-1 rounded-2xl px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                initial={{ opacity: 0, x: -16 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.03 * errorLogs.indexOf(log) }}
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
              </motion.div>
            ))}
          </motion.div>
        )}
      </motion.section>
    </div>
  );
};