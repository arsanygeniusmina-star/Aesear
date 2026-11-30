import React from 'react';
import { Mic, MicOff, AudioLines, Sparkles } from 'lucide-react';
import type { RobotLoopState } from './CompanionView.tsx';

interface AcousticCoreRingProps {
  state: RobotLoopState;
  size?: 'sm' | 'lg';
  onClick?: () => void;
  ariaLabel?: string;
}

export const AcousticCoreRing: React.FC<AcousticCoreRingProps> = ({
  state,
  size = 'lg',
  onClick,
  ariaLabel,
}) => {
  const isListening = state === 'listening';
  const isSpeaking = state === 'speaking';
  const isProcessing = state === 'processing';

  const dim = size === 'sm' ? 'h-12 w-12' : 'h-20 w-20';
  const iconDim = size === 'sm' ? 'h-5 w-5' : 'h-7 w-7';

  const ringClass = isListening
    ? 'border-rose-400/60 bg-rose-500/20 text-rose-200 shadow-[0_0_24px_-4px_rgba(244,63,94,0.45)]'
    : isSpeaking
      ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200 shadow-[0_0_24px_-4px_rgba(34,211,238,0.4)]'
      : isProcessing
        ? 'border-sky-400/50 bg-sky-500/15 text-sky-200'
        : 'border-white/15 bg-white/5 text-cyan-300 hover:border-cyan-400/40 hover:bg-cyan-500/15';

  const content = (
    <span className={`relative inline-flex ${dim} shrink-0 items-center justify-center rounded-full border transition-colors ${ringClass}`}>
      {(isListening || isSpeaking) && (
        <span
          aria-hidden="true"
          className={`animate-ring-breathe pointer-events-none absolute -inset-1.5 rounded-full border ${
            isListening ? 'border-rose-400/40' : 'border-cyan-400/40'
          }`}
        />
      )}

      {isSpeaking ? (
        <span className="flex items-center gap-0.5" aria-hidden="true">
          {[0, 120, 240, 80].map((delay, idx) => (
            <span
              key={idx}
              style={{ animationDelay: `${delay}ms` }}
              className={`animate-wave-bar w-1 rounded-full bg-cyan-300 ${
                size === 'sm' ? 'h-4' : 'h-6'
              }`}
            />
          ))}
        </span>
      ) : isProcessing ? (
        <Sparkles className={`${iconDim} animate-pulse`} aria-hidden="true" />
      ) : isListening ? (
        <MicOff className={iconDim} aria-hidden="true" />
      ) : size === 'sm' ? (
        <AudioLines className={iconDim} aria-hidden="true" />
      ) : (
        <Mic className={iconDim} aria-hidden="true" />
      )}
    </span>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel || 'Toggle voice listening'}
        className="pressable inline-flex items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
      >
        {content}
      </button>
    );
  }

  return content;
};
