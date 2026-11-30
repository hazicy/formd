export interface MentionToken {
  text: string;
  isMention: boolean;
}

const MENTION_SPLIT_RE = /(@[\p{L}\p{N}_-]+(?:\s[\p{L}\p{N}_-]+)?)/u;

/**
 * Splits a message body into plain-text and `@mention` tokens.
 */
export function tokenizeMentions(text: string): MentionToken[] {
  return text.split(MENTION_SPLIT_RE).map((part) => ({
    text: part,
    isMention: part.startsWith('@'),
  }));
}

/**
 * Extracts an active `@query` token at the end of `text` if the user is
 * currently typing a mention (e.g. "hello @Al" -> "Al", "@" -> "").
 * Returns `null` when not typing a mention.
 */
export function extractMentionQuery(text: string): string | null {
  const match = /(?:^|\s)@([^\s@]*)$/.exec(text);
  return match ? match[1] : null;
}

export function applyMentionSelection(text: string, name: string): string {
  return text.replace(/(^|\s)@([^\s@]*)$/, `$1@${name} `);
}

export function insertMentionTrigger(text: string): string {
  const needsSpace = text.length > 0 && !/\s$/.test(text);
  return `${text}${needsSpace ? ' ' : ''}@`;
}

export function filterMentionCandidates(
  candidates: readonly string[],
  query: string,
): string[] {
  const lowered = query.toLowerCase();
  if (!lowered) return [...candidates];
  return candidates.filter((name) => name.toLowerCase().includes(lowered));
}
