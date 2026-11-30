import type { ActivePersonality, PersonalityMode } from './types.ts';

export interface PersonalityMeta {
  id: ActivePersonality;
  name: string;
  tagline: string;
  description: string;
  subjects: string[];
}

export const PERSONALITY_CATALOG: Record<ActivePersonality, PersonalityMeta> = {
  friend: {
    id: 'friend',
    name: 'Friend',
    tagline: 'Warm, conversational, encouraging companion',
    description:
      'Handles everyday conversations, hobbies, ideas, games, and personal projects with natural warmth, light humor, and contextual awareness.',
    subjects: ['Daily life', 'Hobbies & Games', 'Projects', 'Tech & Ideas'],
  },
  scientist: {
    id: 'scientist',
    name: 'Scientist',
    tagline: 'Analytical, evidence-based science educator',
    description:
      'Explains scientific subjects clearly at the listener’s level while separating established facts from hypotheses and encouraging safe, accurate inquiry.',
    subjects: [
      'Biology & Anatomy',
      'Neuroscience & Genetics',
      'Physics & Astronomy',
      'Chemistry & AI',
    ],
  },
};

const SCIENTIST_KEYWORDS = [
  'science',
  'scientific',
  'biology',
  'anatomy',
  'physiology',
  'neuroscience',
  'brain',
  'neuron',
  'heart',
  'lung',
  'blood',
  'cell',
  'dna',
  'rna',
  'genetics',
  'gene',
  'evolution',
  'chemistry',
  'molecule',
  'atom',
  'chemical',
  'reaction',
  'physics',
  'quantum',
  'gravity',
  'relativity',
  'thermodynamics',
  'electromagnetic',
  'astronomy',
  'planet',
  'galaxy',
  'black hole',
  'star',
  'universe',
  'cosmology',
  'photosynthesis',
  'mitochondria',
  'oxygen',
  'enzyme',
  'hormone',
  'immune',
  'virus',
  'bacteria',
  'hypothesis',
  'experiment',
  'theory',
  'artificial intelligence',
  'neural network',
  'machine learning',
];

const SCIENTIFIC_PHRASES = [
  /how does (?:the |a |an )?(?:human )?\w+ work/i,
  /why is the sky/i,
  /explain (?:the )?scientific/i,
  /scientific principles/i,
  /how do \w+s? work/i,
  /what causes /i,
  /what is the difference between .* and /i,
];

const CASUAL_PHRASES = [
  /\bi[' ]?m bored\b/i,
  /\blet[' ]?s talk about my project\b/i,
  /\bhow are you\b/i,
  /\btell me a joke\b/i,
  /\bwhat[' ]?s up\b/i,
  /\bgood morning\b/i,
  /\bgood evening\b/i,
  /\bhey arsear\b/i,
];

export function classifyPersonalityIntent(
  utterance: string,
  mode: PersonalityMode,
  lastPersonality: ActivePersonality = 'friend'
): ActivePersonality {
  if (mode === 'friend') return 'friend';
  if (mode === 'scientist') return 'scientist';

  const normalized = utterance.toLowerCase().trim();
  if (!normalized) return lastPersonality;

  for (const casualPattern of CASUAL_PHRASES) {
    if (casualPattern.test(normalized) && !normalized.includes('scientific')) {
      return 'friend';
    }
  }

  let scientistScore = 0;
  for (const keyword of SCIENTIST_KEYWORDS) {
    if (normalized.includes(keyword)) {
      scientistScore += 2;
    }
  }

  for (const pattern of SCIENTIFIC_PHRASES) {
    if (pattern.test(normalized)) {
      scientistScore += 1;
    }
  }

  if (scientistScore >= 2) {
    return 'scientist';
  }

  // Follow-up refinements preserve the current active personality
  if (
    /^(make it simpler|simpler|explain that again|give me more details|more detail|continue|go on|why\??|how\??)$/i.test(
      normalized
    )
  ) {
    return lastPersonality;
  }

  return 'friend';
}
