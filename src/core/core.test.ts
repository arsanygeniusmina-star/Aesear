import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateRobotAge, buildSystemPrompt } from './identity.ts';
import { classifyPersonalityIntent } from './personality.ts';
import { parseSpokenCommand, DEFAULT_VOICE_PROFILES } from './commands.ts';
import { sanitizeForSpeech, splitIntoSpeechChunks } from './speechSanitizer.ts';
import {
  extractCandidateMemories,
  evaluateDeduplication,
  isSensitiveText,
  retrieveRelevantMemories,
} from './memoryPipeline.ts';
import type { MemoryRecord } from './types.ts';

test('calculateRobotAge computes dynamic days from creation date', () => {
  const age = calculateRobotAge('2026-11-25T00:00:00.000Z', new Date('2026-11-30T12:00:00.000Z'));
  assert.equal(age.days, 5);
  assert.equal(age.humanReadable, '5 days old');
  assert.equal(age.creationDateFormatted, '2026-11-25');
});

test('buildSystemPrompt includes ARSEAR identity, creator Arsany, cardboard body, and memories', () => {
  const prompt = buildSystemPrompt({
    personality: 'scientist',
    activeVoice: DEFAULT_VOICE_PROFILES.british_male,
    creationDateIso: '2026-11-25T00:00:00.000Z',
    memories: [
      {
        id: 'm1',
        userId: 'default',
        category: 'interest',
        content: 'User is interested in artificial intelligence.',
        importance: 0.9,
        createdAt: '2026-11-29T00:00:00.000Z',
        updatedAt: '2026-11-29T00:00:00.000Z',
      },
    ],
    now: new Date('2026-11-30T12:00:00.000Z'),
  });

  assert.match(prompt, /You are ARSEAR/);
  assert.match(prompt, /built by Arsany/);
  assert.match(prompt, /cardboard/i);
  assert.match(prompt, /5 days old/);
  assert.match(prompt, /ACTIVE PERSONALITY: SCIENTIST/);
  assert.match(prompt, /do not force every answer into one sentence/i);
  assert.match(prompt, /NVIDIA NIM is the only language-model brain/i);
  assert.match(prompt, /User is interested in artificial intelligence/);
});

test('classifyPersonalityIntent routes casual vs scientific queries accurately', () => {
  assert.equal(classifyPersonalityIntent("I'm bored.", 'auto', 'scientist'), 'friend');
  assert.equal(classifyPersonalityIntent('How does the human heart work?', 'auto', 'friend'), 'scientist');
  assert.equal(classifyPersonalityIntent("Let's talk about my project.", 'auto', 'scientist'), 'friend');
  assert.equal(classifyPersonalityIntent('Explain the scientific principles behind my project.', 'auto', 'friend'), 'scientist');
  assert.equal(classifyPersonalityIntent('Tell me a joke', 'scientist', 'scientist'), 'scientist');
  assert.equal(classifyPersonalityIntent('What is quantum mechanics?', 'friend', 'friend'), 'friend');
});

test('parseSpokenCommand recognizes voice, personality, audio, and system commands', () => {
  assert.deepEqual(parseSpokenCommand('Change your voice to British male.'), {
    type: 'switch_voice',
    voiceId: 'british_male',
    targetLabel: 'British Male',
  });
  assert.deepEqual(parseSpokenCommand('Change your voice to American woman'), {
    type: 'switch_voice',
    voiceId: 'american_female',
    targetLabel: 'American Male 2',
  });
  assert.deepEqual(parseSpokenCommand('Use voice four'), {
    type: 'switch_voice',
    voiceId: 'british_female',
    targetLabel: 'British Male 2',
  });
  assert.deepEqual(parseSpokenCommand('Change your voice'), { type: 'ask_which_voice' });
  assert.deepEqual(parseSpokenCommand('Return to your previous voice'), { type: 'previous_voice' });
  assert.deepEqual(parseSpokenCommand('Use your default voice'), { type: 'default_voice' });

  const sci = parseSpokenCommand('Switch to Scientist mode');
  assert.equal(sci?.type, 'set_personality_mode');
  if (sci?.type === 'set_personality_mode') assert.equal(sci.mode, 'scientist');

  const auto = parseSpokenCommand('Return to automatic mode');
  assert.equal(auto?.type, 'set_personality_mode');
  if (auto?.type === 'set_personality_mode') assert.equal(auto.mode, 'auto');

  assert.deepEqual(parseSpokenCommand('Stop speaking'), { type: 'stop_speaking' });
  assert.deepEqual(parseSpokenCommand('Speak more slowly'), { type: 'adjust_speed', delta: -0.1 });
  assert.deepEqual(parseSpokenCommand('Make it simpler'), { type: 'conversation_followup', instruction: 'simpler' });
});

test('sanitizeForSpeech removes markdown symbols and chunks cleanly', () => {
  const dirty = '## Heart Anatomy\nThe **left ventricle** pumps `oxygenated` blood! Visit [info](https://example.com).';
  const clean = sanitizeForSpeech(dirty);
  assert.equal(clean.includes('#'), false);
  assert.equal(clean.includes('**'), false);
  assert.equal(clean.includes('`'), false);
  assert.equal(clean.includes('https://'), false);
  assert.match(clean, /left ventricle/);

  const chunks = splitIntoSpeechChunks('First sentence is short. Second sentence is also short. Third sentence makes it split.', 55);
  assert.ok(chunks.length >= 2);
});

test('memoryPipeline filters sensitive secrets, deduplicates, and retrieves relevant memories', () => {
  assert.equal(isSensitiveText('My password is supersecret123'), true);
  assert.equal(isSensitiveText('My API key is sk-proj-1234567890abcdef'), true);
  assert.equal(extractCandidateMemories('My password is 123456').length, 0);

  const extracted = extractCandidateMemories('I really like artificial intelligence and robotics');
  assert.equal(extracted.length, 1);
  assert.equal(extracted[0].category, 'interest');

  const existing: MemoryRecord[] = [
    {
      id: 'm1',
      userId: 'default',
      category: 'interest',
      content: 'User is interested in artificial intelligence and robotics.',
      importance: 0.85,
      createdAt: '2026-11-29T00:00:00.000Z',
      updatedAt: '2026-11-29T00:00:00.000Z',
    },
    {
      id: 'm2',
      userId: 'default',
      category: 'project',
      content: 'User is working on a cardboard humanoid robot.',
      importance: 0.9,
      createdAt: '2026-11-29T00:00:00.000Z',
      updatedAt: '2026-11-29T00:00:00.000Z',
    },
  ];

  const dup = evaluateDeduplication(extracted[0], existing);
  assert.equal(dup.action, 'skip');

  const retrieved = retrieveRelevantMemories('What should I build next with artificial intelligence?', existing);
  assert.equal(retrieved[0].id, 'm1');
});

test('all four default voice profiles ship with curated Fish Audio reference IDs', () => {
  for (const id of ['american_male', 'british_male', 'american_female', 'british_female'] as const) {
    const profile = DEFAULT_VOICE_PROFILES[id];
    assert.match(profile.fishAudioReferenceId, /^[a-f0-9]{32}$/);
    assert.ok(profile.fishAudioModelTitle.length > 0);
  }
});
