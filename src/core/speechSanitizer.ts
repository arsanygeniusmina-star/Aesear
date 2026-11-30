/**
 * Converts AI markdown/code/JSON text into clean, natural spoken prose
 * so TTS engines never read '#', '*', backticks, or raw URLs aloud.
 */
export function sanitizeForSpeech(input: string): string {
  if (!input) return '';

  let text = input;

  // Remove fenced code blocks unless tiny inline reference, replacing with natural phrase
  text = text.replace(/```[\s\S]*?```/g, ' I have shown the code example on the screen. ');

  // Remove inline code backticks while preserving the identifier
  text = text.replace(/`([^`]+)`/g, '$1');

  // Convert markdown links [label](url) -> label
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1');

  // Remove raw URLs
  text = text.replace(/https?:\/\/\S+/g, '');

  // Strip markdown headings (#, ##, etc.)
  text = text.replace(/^#{1,6}\s+/gm, '');

  // Strip bold/italic/strikethrough markers
  text = text.replace(/\*\*\*([^*]+)\*\*\*/g, '$1');
  text = text.replace(/\*\*([^*]+)\*\*/g, '$1');
  text = text.replace(/\*([^*]+)\*/g, '$1');
  text = text.replace(/__([^_]+)__/g, '$1');
  text = text.replace(/_([^_]+)_/g, '$1');
  text = text.replace(/~~([^~]+)~~/g, '$1');

  // Convert bullet/numbered markdown list prefixes into clean sentence breaks
  text = text.replace(/^\s*[-*+]\s+/gm, '');
  text = text.replace(/^\s*\d+\.\s+/gm, '');

  // Remove blockquote arrows
  text = text.replace(/^\s*>\s*/gm, '');

  // Collapse excess newlines and whitespace into natural pauses
  text = text.replace(/\n{2,}/g, '. ');
  text = text.replace(/\n/g, ' ');
  text = text.replace(/\s{2,}/g, ' ').trim();

  // Fix accidental double punctuation like ".. "
  text = text.replace(/\.\s*\./g, '.');

  return text;
}

/**
 * Splits spoken text into natural sentence chunks for fast time-to-first-audio.
 */
export function splitIntoSpeechChunks(text: string, maxChunkChars = 220): string[] {
  const clean = sanitizeForSpeech(text);
  if (!clean) return [];

  const sentences = clean.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [clean];
  const chunks: string[] = [];
  let current = '';

  for (const sentence of sentences) {
    const trimmed = sentence.trim();
    if (!trimmed) continue;

    if (!current) {
      current = trimmed;
    } else if (current.length + 1 + trimmed.length <= maxChunkChars) {
      current = `${current} ${trimmed}`;
    } else {
      chunks.push(current);
      current = trimmed;
    }
  }

  if (current) {
    chunks.push(current);
  }

  return chunks;
}
