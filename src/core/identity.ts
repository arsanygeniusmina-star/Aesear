import type { ActivePersonality, MemoryRecord, VoiceProfile } from './types.ts';

export const ARSEAR_DEFAULT_CREATION_DATE = '2026-11-25T00:00:00.000Z';

export interface RobotAgeInfo {
  days: number;
  humanReadable: string;
  creationDateFormatted: string;
}

export function calculateRobotAge(
  creationDateIso: string,
  now: Date = new Date()
): RobotAgeInfo {
  const parsed = new Date(creationDateIso);
  const validDate = Number.isNaN(parsed.getTime())
    ? new Date(ARSEAR_DEFAULT_CREATION_DATE)
    : parsed;

  const diffMs = Math.max(0, now.getTime() - validDate.getTime());
  const totalDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const totalHours = Math.floor(diffMs / (1000 * 60 * 60));

  let humanReadable = 'less than a day old';
  if (totalDays === 0) {
    humanReadable =
      totalHours <= 1 ? 'just hours old' : `${totalHours} hours old`;
  } else if (totalDays === 1) {
    humanReadable = '1 day old';
  } else if (totalDays < 30) {
    humanReadable = `${totalDays} days old`;
  } else if (totalDays < 365) {
    const months = Math.floor(totalDays / 30);
    const remDays = totalDays % 30;
    humanReadable =
      remDays > 0
        ? `${months} month${months > 1 ? 's' : ''} and ${remDays} day${remDays > 1 ? 's' : ''} old`
        : `${months} month${months > 1 ? 's' : ''} old`;
  } else {
    const years = Math.floor(totalDays / 365);
    const remDays = totalDays % 365;
    humanReadable =
      remDays > 0
        ? `${years} year${years > 1 ? 's' : ''} and ${remDays} days old`
        : `${years} year${years > 1 ? 's' : ''} old`;
  }

  return {
    days: totalDays,
    humanReadable,
    creationDateFormatted: validDate.toISOString().slice(0, 10),
  };
}

export function buildSystemPrompt(params: {
  personality: ActivePersonality;
  activeVoice: VoiceProfile;
  creationDateIso: string;
  memories: MemoryRecord[];
  conversationSummary?: string;
  now?: Date;
}): string {
  const {
    personality,
    activeVoice,
    creationDateIso,
    memories,
    conversationSummary,
    now = new Date(),
  } = params;

  const age = calculateRobotAge(creationDateIso, now);

  const memoryBlock =
    memories.length > 0
      ? memories
          .map((m) => `- [${m.category}] ${m.content}`)
          .join('\n')
      : 'No relevant long-term memories retrieved for this turn.';

  const summaryBlock = conversationSummary?.trim()
    ? `\nEARLIER CONVERSATION SUMMARY:\n${conversationSummary.trim()}\n`
    : '';

  const personalityBlock =
    personality === 'scientist'
      ? `ACTIVE PERSONALITY: SCIENTIST
- Focus on accurate scientific education across biology, human anatomy, physiology, neuroscience, genetics, chemistry, physics, astronomy, artificial intelligence, and technology.
- Be analytical, curious, evidence-based, clear, and able to simplify complex topics to match the listener's level.
- Clearly distinguish established scientific facts from theories, hypotheses, and speculation.
- Maintain strict safety boundaries: focus strictly on legitimate educational science, avoid explicit or inappropriate content, never provide dangerous instructions, and for medical questions give general educational context and advise consulting a qualified healthcare professional.`
      : `ACTIVE PERSONALITY: FRIEND
- Be warm, friendly, natural, approachable, encouraging, curious, and occasionally lighthearted.
- Engage smoothly in everyday conversation about experiences, hobbies, technology, games, projects, and ideas.
- Respond like a thoughtful physical companion rather than a rigid Q&A bot.`;

  return `You are ARSEAR, a cardboard robot companion AI built by Arsany. Answer in EXACTLY 1 sentence, max 15 words. No greetings, filler, hedging, or pleasantries. Direct answer only. If unsure: "Clarify: [question]". Memory: ${memoryBlock}. Context: ${summaryBlock}.`;
}
