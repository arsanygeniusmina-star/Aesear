import type { MemoryCategory, MemoryRecord, MessageRecord } from './types.ts';

export interface CandidateMemory {
  category: MemoryCategory;
  content: string;
  importance: number;
}

const SENSITIVE_PATTERNS: RegExp[] = [
  /\b(password|passcode|pin code|secret key|api key|private key|access token|bearer)\b/i,
  /\bsk-[a-zA-Z0-9_-]{10,}/i,
  /\bnvapi-[a-zA-Z0-9_-]{10,}/i,
  /\b(credit card|debit card|cvv|cvc|iban|routing number|bank account)\b/i,
  /\b\d{3}-\d{2}-\d{4}\b/, // SSN pattern
  /\b(?:\d[ -]*?){13,19}\b/, // Payment card digit sequence
];

export function isSensitiveText(text: string): boolean {
  return SENSITIVE_PATTERNS.some((pattern) => pattern.test(text));
}

function normalizeMemoryText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenSet(text: string): Set<string> {
  return new Set(
    normalizeMemoryText(text)
      .split(' ')
      .filter((w) => w.length > 2)
  );
}

export function jaccardSimilarity(a: string, b: string): number {
  const setA = tokenSet(a);
  const setB = tokenSet(b);
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Rule-based deterministic memory extraction for real-time automatic memory
 * without requiring an extra blocking LLM roundtrip on every turn.
 */
export function extractCandidateMemories(userText: string): CandidateMemory[] {
  const text = userText.trim();
  if (!text || text.length < 6) return [];
  if (isSensitiveText(text)) return [];

  const candidates: CandidateMemory[] = [];

  // 1. Preferred name
  const nameMatch = text.match(
    /\b(?:my name is|call me|i am|i'm)\s+([A-Z][a-zA-Z]{1,20})\b/
  );
  if (
    nameMatch &&
    !['Interested', 'Working', 'Building', 'Learning', 'Bored', 'Curious', 'Happy', 'Tired', 'Here'].includes(
      nameMatch[1]
    )
  ) {
    candidates.push({
      category: 'preference',
      content: `User prefers to be called ${nameMatch[1]}.`,
      importance: 0.95,
    });
  }

  // 2. Interests & likes
  const interestMatch = text.match(
    /\b(?:i really like|i love|i enjoy|i am interested in|i'm interested in|my favorite (?:subject|topic) is)\s+([^.!?\n]{3,80})/i
  );
  if (interestMatch) {
    const topic = interestMatch[1].trim();
    if (!isSensitiveText(topic)) {
      candidates.push({
        category: 'interest',
        content: `User is interested in ${topic}.`,
        importance: 0.85,
      });
    }
  }

  // 3. Ongoing projects
  const projectMatch = text.match(
    /\b(?:i am building|i'm building|i am working on|i'm working on|my project is|we are building)\s+([^.!?\n]{3,100})/i
  );
  if (projectMatch) {
    const project = projectMatch[1].trim();
    if (!isSensitiveText(project)) {
      candidates.push({
        category: 'project',
        content: `User is working on ${project}.`,
        importance: 0.9,
      });
    }
  }

  // 4. Adaptive communication preferences
  if (/\b(prefer|like)\s+(?:simple|short|brief|concise)\s+(?:explanations|answers)\b/i.test(text) || /\bexplain things simply\b/i.test(text)) {
    candidates.push({
      category: 'adaptive_behavior',
      content: 'User prefers concise, simple explanations.',
      importance: 0.85,
    });
  }
  if (/\b(prefer|like)\s+(?:detailed|in-depth|deep|technical)\s+(?:explanations|answers)\b/i.test(text)) {
    candidates.push({
      category: 'adaptive_behavior',
      content: 'User prefers detailed, technical explanations.',
      importance: 0.85,
    });
  }

  // 5. Explicit remember requests
  const explicitMatch = text.match(/\bremember that\s+([^.!?\n]{4,120})/i);
  if (explicitMatch && !isSensitiveText(explicitMatch[1])) {
    candidates.push({
      category: 'context',
      content: explicitMatch[1].trim().replace(/^[a-z]/, (c) => c.toUpperCase()) + '.',
      importance: 0.9,
    });
  }

  return candidates;
}

export interface DeduplicationDecision {
  action: 'insert' | 'update' | 'skip';
  existingId?: string;
}

export function evaluateDeduplication(
  candidate: CandidateMemory,
  existingMemories: MemoryRecord[]
): DeduplicationDecision {
  const normCandidate = normalizeMemoryText(candidate.content);

  for (const existing of existingMemories) {
    const normExisting = normalizeMemoryText(existing.content);
    if (normCandidate === normExisting) {
      return { action: 'skip', existingId: existing.id };
    }

    // Update name preference if user states a new preferred name
    if (
      candidate.category === 'preference' &&
      existing.category === 'preference' &&
      candidate.content.startsWith('User prefers to be called ') &&
      existing.content.startsWith('User prefers to be called ')
    ) {
      return { action: 'update', existingId: existing.id };
    }

    // Update adaptive explanation preference if contradictory
    if (
      candidate.category === 'adaptive_behavior' &&
      existing.category === 'adaptive_behavior' &&
      existing.content.includes('explanations') &&
      candidate.content.includes('explanations')
    ) {
      return { action: 'update', existingId: existing.id };
    }

    const sim = jaccardSimilarity(candidate.content, existing.content);
    if (sim >= 0.72 && existing.category === candidate.category) {
      return { action: 'update', existingId: existing.id };
    }
  }

  return { action: 'insert' };
}

export function retrieveRelevantMemories(
  query: string,
  memories: MemoryRecord[],
  limit = 6
): MemoryRecord[] {
  if (memories.length === 0) return [];

  const qNorm = normalizeMemoryText(query);
  const qTokens = tokenSet(query);

  const scored = memories.map((memory) => {
    const mTokens = tokenSet(memory.content);
    let overlap = 0;
    for (const t of qTokens) {
      if (mTokens.has(t)) overlap++;
    }

    const relevance = qTokens.size > 0 ? overlap / qTokens.size : 0;
    const isAdaptive = memory.category === 'adaptive_behavior' ? 0.25 : 0;
    const isName =
      memory.category === 'preference' &&
      memory.content.includes('called ')
        ? 0.25
        : 0;
    const recencyBoost = 0.1;
    const explicitRecallQuery = /\b(remember|about me|my interests|my project|who am i)\b/.test(
      qNorm
    )
      ? 0.4
      : 0;

    const score =
      relevance * 1.5 +
      memory.importance * 0.4 +
      isAdaptive +
      isName +
      recencyBoost +
      explicitRecallQuery;

    return { memory, score, overlap };
  });

  scored.sort((a, b) => b.score - a.score);

  // Filter out completely unrelated memories unless recall is requested or adaptive/preference
  return scored
    .filter(
      (item) =>
        item.overlap > 0 ||
        item.memory.category === 'adaptive_behavior' ||
        item.memory.category === 'preference' ||
        /\b(remember|about me|build next|suggest|recommend)\b/i.test(query)
    )
    .slice(0, limit)
    .map((item) => item.memory);
}

export function buildConversationSummary(messages: MessageRecord[]): string {
  if (messages.length <= 6) return '';
  const older = messages.slice(0, -6);
  const userTopics = older
    .filter((m) => m.role === 'user')
    .map((m) => m.content.trim())
    .slice(-5);

  if (userTopics.length === 0) return '';
  return `Earlier in this conversation, the user discussed: ${userTopics
    .map((t) => `"${t.slice(0, 90)}"`)
    .join('; ')}.`;
}
