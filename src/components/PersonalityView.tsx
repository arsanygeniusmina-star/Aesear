import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Check, Brain, Heart, Zap } from 'lucide-react';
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
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'auto',
      title: 'Automatic Switching',
      subtitle: 'Intent-aware routing',
      detail:
        'ARSEAR automatically selects Friend for everyday chat and Scientist for biology, anatomy, physics, astronomy, chemistry, and AI questions.',
      icon: Brain,
    },
    {
      id: 'friend',
      title: 'Friend Mode',
      subtitle: PERSONALITY_CATALOG.friend.tagline,
      detail: PERSONALITY_CATALOG.friend.description,
      icon: Heart,
    },
    {
      id: 'scientist',
      title: 'Scientist Mode',
      subtitle: PERSONALITY_CATALOG.scientist.tagline,
      detail: PERSONALITY_CATALOG.scientist.description,
      icon: Zap,
    },
  ];

  return (
    <motion.div
      className="space-y-5"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ staggerChildren: 0.05 }}
    >
      {/* Mode Selector */}
      <motion.section
        className="glass-panel rounded-3xl p-5 sm:p-6"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 400, damping: 35 }}
      >
        <h1 className="font-display text-xl font-semibold text-slate-100">
          Personality & Response Style
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          Choose how ARSEAR thinks and speaks. Automatic mode routes by topic intent.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
          {modes.map((mode) => {
            const active = settings.personalityMode === mode.id;
            const Icon = mode.icon;
            return (
              <motion.button
                key={mode.id}
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    personalityMode: mode.id,
                    activePersonality:
                      mode.id === 'auto' ? settings.activePersonality : mode.id,
                  })
                }
                className={`relative glass-panel rounded-2xl p-5 transition-colors ${
                  active
                    ? 'glass-panel-active ring-1 ring-cyan-400/40'
                    : 'hover:ring-1 hover:ring-white/10'
                }`}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.99 }}
                layout
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ type: 'spring', stiffness: 400, damping: 35, delay: 0.05 * (modes.indexOf(mode) + 1) }}
              >
                {active && (
                  <motion.div
                    className="absolute -top-2 -right-2 h-5 w-5 rounded-full bg-cyan-400"
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                  >
                    <Check className="h-3.5 w-3.5 text-slate-950 mx-auto my-[1.5px]" />
                  </motion.div>
                )}
                <div className="flex items-center gap-2">
                  <Icon className="h-5 w-5 text-cyan-300" aria-hidden="true" />
                  <span className="font-display text-sm font-semibold text-slate-100">
                    {mode.title}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-slate-400">{mode.subtitle}</p>
                <p className="mt-3 text-xs leading-relaxed text-slate-300">{mode.detail}</p>
              </motion.button>
            );
          })}
        </div>

        {/* Live Intent Classifier Demo */}
        <motion.div
          className="mt-6 border-t border-white/10 pt-5"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2, duration: 0.2 }}
        >
          <label htmlFor="personality-demo-input" className="block text-xs font-medium text-slate-300">
            Live Classifier Demo
          </label>
          <input
            id="personality-demo-input"
            type="text"
            value={samplePrompt}
            onChange={(e) => setSamplePrompt(e.target.value)}
            placeholder="Type a question to see which personality would respond..."
            className="glass-input mt-1.5 min-h-[44px] w-full rounded-xl px-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-500"
          />
          <div className="mt-3 flex items-center gap-3 text-xs">
            <span className="text-slate-400">Predicted:</span>
            <motion.span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl font-medium ${
                predicted === 'friend'
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : 'bg-cyan-500/20 text-cyan-200'
              }`}
              key={predicted}
              initial={{ scale: 0.9 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 400, damping: 35 }}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
              <span className="capitalize">{predicted}</span>
            </motion.span>
            <span className="text-slate-500">mode</span>
          </div>
        </motion.div>
      </motion.section>
    </motion.div>
  );
};