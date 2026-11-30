import React, { useMemo } from 'react';
import type { RobotLoopState } from './CompanionView.tsx';

interface AcousticCoreRingProps {
  state: RobotLoopState;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  onClick?: () => void;
  ariaLabel?: string;
  className?: string;
}

const SIZE_MAP = {
  sm: 56,
  md: 80,
  lg: 112,
  xl: 144,
} as const;

const STROKE_WIDTH_MAP = {
  sm: 3,
  md: 4,
  lg: 5,
  xl: 6,
} as const;

export const AcousticCoreRing: React.FC<AcousticCoreRingProps> = ({
  state,
  size = 'md',
  onClick,
  ariaLabel,
  className = '',
}) => {
  const diameter = SIZE_MAP[size];
  const strokeWidth = STROKE_WIDTH_MAP[size];
  const radius = (diameter - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const progressMap: Record<RobotLoopState, number> = {
    idle: 0.15,
    listening: 0.75,
    processing: 0.5,
    speaking: 0.9,
  };

  const strokeDashoffset = circumference * (1 - progressMap[state]);

  const ringClass = useMemo(
    () => `acoustic-ring ${state}`,
    [state]
  );

  const glowColor = useMemo(() => {
    switch (state) {
      case 'listening': return 'rgba(34, 211, 238, 0.4)';
      case 'processing': return 'rgba(245, 158, 11, 0.4)';
      case 'speaking': return 'rgba(244, 63, 94, 0.4)';
      default: return 'rgba(34, 211, 238, 0.25)';
    }
  }, [state]);

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className={`relative flex items-center justify-center pressable ${className}`}
      style={{
        width: diameter,
        height: diameter,
        borderRadius: '50%',
        background: 'radial-gradient(circle at 30% 30%, rgba(34, 211, 238, 0.08) 0%, transparent 60%)',
      }}
    >
      {/* Ambient glow behind ring */}
      <div
        className="absolute inset-0 rounded-full blur-xl opacity-60 transition-opacity duration-300"
        style={{
          background: `radial-gradient(circle, ${glowColor} 0%, transparent 70%)`,
          transform: state === 'listening' || state === 'speaking' ? 'scale(1.3)' : 'scale(1)',
        }}
        aria-hidden="true"
      />

      {/* SVG Ring */}
      <svg
        className={ringClass}
        width={diameter}
        height={diameter}
        viewBox={`0 0 ${diameter} ${diameter}`}
        aria-hidden="true"
      >
        {/* Track */}
        <circle
          cx={diameter / 2}
          cy={diameter / 2}
          r={radius}
          fill="none"
          stroke="rgba(255, 255, 255, 0.06)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />

        {/* Progress ring */}
        <circle
          cx={diameter / 2}
          cy={diameter / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          style={{
            transition: 'stroke-dashoffset 400ms cubic-bezier(0.16, 1, 0.3, 1), stroke 300ms ease, filter 300ms ease',
            filter: state === 'listening' || state === 'speaking'
              ? 'drop-shadow(0 0 8px currentColor)'
              : 'drop-shadow(0 0 4px currentColor)',
          }}
          color={state === 'idle' ? '#22D3EE' : state === 'listening' ? '#22D3EE' : state === 'processing' ? '#F59E0B' : '#F43F5E'}
        />

        {/* Center dot for speaking */}
        {state === 'speaking' && (
          <circle
            cx={diameter / 2}
            cy={diameter / 2}
            r={strokeWidth * 1.5}
            fill="currentColor"
            color="#F43F5E"
            className="animate-pulse-center"
          />
        )}

        {/* Wave bars for listening */}
        {state === 'listening' && (
          <g className="wave-bars" style={{ transformOrigin: `${diameter / 2}px ${diameter / 2}px` }}>
            {[0, 1, 2, 3, 4].map((i) => (
              <rect
                key={i}
                x={diameter / 2 - 2 + i * 4}
                y={diameter / 2 - radius * 0.8}
                width={3}
                height={radius * 1.6}
                rx={1.5}
                fill="currentColor"
                color="#22D3EE"
                className="animate-wave-bar"
                style={{
                  animationDelay: `${i * 80}ms`,
                  transformOrigin: `center ${diameter / 2}px`,
                }}
              />
            ))}
          </g>
        )}
      </svg>

      {/* Pulse rings for active states */}
      {(state === 'listening' || state === 'speaking') && (
        <div className="absolute inset-0 rounded-full animate-pulse-glow" aria-hidden="true" />
      )}

      {state === 'listening' && (
        <div className="absolute inset-0 rounded-full animate-pulse-rose" aria-hidden="true" style={{ animationDuration: '1.4s' }} />
      )}
    </button>
  );
};