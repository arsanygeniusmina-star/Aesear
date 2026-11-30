import React, { useState } from 'react';
import { Check } from 'lucide-react';
import {
  PERSONALITY_CATALOG,
  classifyPersonalityIntent,
} from '../core/personality.ts';
import type { AppSettings, PersonalityMode } from '../core/types.ts';

interface PersonalityViewProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
}

export const PersonalityView: React.FC<PersonalityViewProps> = ({
  settings,
  onUpdateSettings,
}) => {
  const [samplePrompt, setSamplePrompt] = useState(
    'How does the human heart work?'
  );
  const predicted = classifyPersonalityIntent(
    samplePrompt,
    'auto',
    settings.activePersonality
  );

  const modes: Array<{
    id: PersonalityMode;
    title: string;
    subtitle: string;
    detail: string;
  }> = [
    {
      id: 'auto',
      title: 'Automatic Switching',
      subtitle: 'Intent-aware routing',
      detail:
        'ARSEAR automatically selects Friend for everyday chat and Scientist for biology, anatomy, physics, astronomy, chemistry, and AI questions.',
    },
    {
      id: 'friend',
      title: 'Friend Mode',
      subtitle: PERSONALITY_CATALOG.friend.tagline,
      detail: PERSONALITY_CATALOG.friend.description,
    },
    {
      id: 'scientist',
      title: 'Scientist Mode',
      subtitle: PERSONALITY_CATALOG.scientist.tagline,
      detail: PERSONALITY_CATALOG.scientist.description,
    },
  ];

  return (
    <div className="space-y-5">
      <section className="glass-panel rounded-3xl p-5 sm:p-6">
        <h1 className="font-display text-xl font-semibold text-slate-100">
          Personality Architecture
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          Both personalities share ARSEAR&apos;s permanent identity, creator Arsany, long-term memory, and active voice.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
          {modes.map((m) => {
            const selected = settings.personalityMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() =>
                  void onUpdateSettings({
                    personalityMode: m.id,
                    activePersonality:
                      m.id === 'auto' ? settings.activePersonality : m.id,
                  })
                }
                className={`pressable flex min-h-[120px] flex-col justify-between rounded-2xl p-5 text-left transition-colors ${
                  selected
                    ? 'glass-panel-active'
                    : 'glass-surface hover:bg-white/10'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-display text-sm font-semibold text-slate-100">
                      {m.title}
                    </h2>
                    {selected && (
                      <Check
                        className="h-4 w-4 shrink-0 text-cyan-300"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <p className="mt-1 text-xs text-cyan-300">{m.subtitle}</p>
                  <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
                    {m.detail}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Personality Capabilities & Live Router Tester */}
      <section className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {(['friend', 'scientist'] as const).map((key) => {
          const meta = PERSONALITY_CATALOG[key];
          return (
            <article
              key={key}
              className="glass-panel rounded-3xl p-5"
            >
              <h2 className="font-display text-base font-semibold text-slate-100">
                {meta.name} Personality
              </h2>
              <p className="mt-1 text-xs text-cyan-300">{meta.tagline}</p>
              <p className="mt-3 text-xs leading-relaxed text-slate-300">
                {meta.description}
              </p>
              <p className="mt-3 text-xs text-slate-400">
                Focus: {meta.subjects.join(' · ')}
              </p>
            </article>
          );
        })}
      </section>

      <section className="glass-panel rounded-3xl p-5 sm:p-6">
        <h2 className="font-display text-sm font-semibold text-slate-100">
          Automatic Intent Routing Preview
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          Test how ARSEAR classifies spoken utterances when Automatic Switching is enabled.
        </p>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
          <label htmlFor="intent-preview-input" className="sr-only">
            Sample spoken phrase
          </label>
          <input
            id="intent-preview-input"
            type="text"
            value={samplePrompt}
            onChange={(e) => setSamplePrompt(e.target.value)}
            className="glass-input min-h-[46px] flex-1 rounded-2xl px-4 py-2 text-sm text-slate-100"
          />
          <div className="glass-surface flex min-h-[46px] items-center rounded-2xl px-4 py-2 text-xs text-slate-200 whitespace-nowrap">
            Routed Personality:{' '}
            <strong className="ml-1.5 capitalize text-cyan-300">
              {predicted}
            </strong>
          </div>
        </div>
      </section>
    </div>
  );
};
