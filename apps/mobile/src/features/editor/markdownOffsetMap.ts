export interface TextRange {
  start: number;
  end: number;
}

export interface OffsetMap {
  plainToMarkdown(offset: number): number;
  markdownToPlain(offset: number): number;
  plainRangeToMarkdown(range: TextRange): TextRange;
  markdownRangeToPlain(range: TextRange): TextRange;
}

/**
 * Strips common Markdown syntax to produce an approximate plain-text view when
 * the native editor has not emitted `onChangeText` yet.
 */
export function markdownToApproxPlainText(markdown: string): string {
  return markdown
    .replace(/^#{1,6}[ \t]+/gm, '')
    .replace(/^[ \t]*([-*+]|\d+[.)])[ \t]+/gm, '')
    .replace(/^[ \t]*>[ \t]?/gm, '')
    .replace(/\[([^\]]+)\]\((?:[^()\\]|\\.|(?:\([^()]*\)))*\)/g, '$1')
    .replace(/(\*\*|__|~~|\|\|)/g, '')
    .replace(/(^|[^\w*])\*([^*]+)\*(?!\*)/g, '$1$2');
}

function skipLinkDestination(markdown: string, openParenIndex: number): number {
  let depth = 0;
  let i = openParenIndex;
  while (i < markdown.length) {
    const ch = markdown[i];
    if (ch === '\\' && i + 1 < markdown.length) {
      i += 2;
      continue;
    }
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
    i += 1;
  }
  return openParenIndex + 1;
}

function skipLinePrefix(
  markdown: string,
  m: number,
  plainText: string,
  p: number,
): number {
  const rest = markdown.slice(m);
  const match = rest.match(/^(?:#{1,6}[ \t]+|[ \t]*(?:[-*+]|\d+[.)])[ \t]+|[ \t]*>[ \t]?)/);
  if (!match) return m;
  const prefixLen = match[0].length;
  // Only skip the prefix if plainText does not literally start with it.
  if (plainText.startsWith(match[0], p)) return m;
  return m + prefixLen;
}

/**
 * Builds a bidirectional offset map between a raw Markdown document (stored in
 * Yjs) and its rendered plain text (used by EnrichedMarkdownTextInput selection
 * coordinates).
 */
export function buildOffsetMap(markdown: string, plainText: string): OffsetMap {
  const effectivePlain =
    plainText.length === 0 && markdown.length > 0
      ? markdownToApproxPlainText(markdown)
      : plainText;

  const plainLen = effectivePlain.length;
  const mdLen = markdown.length;

  // plainToMd[p] = markdown index corresponding to plainText index p,
  // with a sentinel at plainToMd[plainLen].
  const plainToMd = new Int32Array(plainLen + 1);

  let m = 0;
  let p = 0;

  while (p < plainLen && m < mdLen) {
    if (m === 0 || markdown[m - 1] === '\n') {
      m = skipLinePrefix(markdown, m, effectivePlain, p);
    }

    if (m < mdLen && markdown[m] === ']' && markdown[m + 1] === '(') {
      m = skipLinkDestination(markdown, m + 1);
      continue;
    }

    if (m < mdLen && markdown[m] === effectivePlain[p]) {
      plainToMd[p] = m;
      p += 1;
      m += 1;
      continue;
    }

    // Handle escaped markdown characters like \* or \[
    if (
      m + 1 < mdLen &&
      markdown[m] === '\\' &&
      markdown[m + 1] === effectivePlain[p]
    ) {
      plainToMd[p] = m + 1;
      p += 1;
      m += 2;
      continue;
    }

    // Advance in markdown looking for the next matching character.
    let found = -1;
    let scan = m + 1;
    while (scan < mdLen) {
      if (markdown[scan] === ']' && markdown[scan + 1] === '(') {
        scan = skipLinkDestination(markdown, scan + 1);
        continue;
      }
      if (markdown[scan] === effectivePlain[p]) {
        found = scan;
        break;
      }
      scan += 1;
    }

    if (found !== -1) {
      plainToMd[p] = found;
      p += 1;
      m = found + 1;
    } else {
      // Character only exists in plainText (e.g. synthetic list/formatting char);
      // anchor at the current markdown position.
      plainToMd[p] = m;
      p += 1;
    }
  }

  while (p < plainLen) {
    plainToMd[p] = mdLen;
    p += 1;
  }
  plainToMd[plainLen] = mdLen;

  const plainToMarkdown = (offset: number): number => {
    const clamped = Math.max(0, Math.min(offset, plainLen));
    return plainToMd[clamped];
  };

  const markdownToPlain = (offset: number): number => {
    const clamped = Math.max(0, Math.min(offset, mdLen));
    if (plainLen === 0) return 0;
    let lo = 0;
    let hi = plainLen;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (plainToMd[mid] < clamped) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    return lo;
  };

  const plainRangeToMarkdown = (range: TextRange): TextRange => {
    const start = Math.max(0, Math.min(range.start, range.end, plainLen));
    const end = Math.max(start, Math.min(Math.max(range.start, range.end), plainLen));
    if (start === end) {
      const pos = plainToMarkdown(start);
      return { start: pos, end: pos };
    }
    const mdStart = plainToMarkdown(start);
    // Use end - 1 + 1 so trailing closing markers (e.g. `**` or `](url)`) are not swallowed.
    const mdEnd = Math.min(mdLen, plainToMarkdown(end - 1) + 1);
    return { start: mdStart, end: Math.max(mdStart, mdEnd) };
  };

  const markdownRangeToPlain = (range: TextRange): TextRange => {
    const mdStart = Math.max(0, Math.min(range.start, range.end, mdLen));
    const mdEnd = Math.max(mdStart, Math.min(Math.max(range.start, range.end), mdLen));
    const start = markdownToPlain(mdStart);
    const end = markdownToPlain(mdEnd);
    return { start, end: Math.max(start, end) };
  };

  return {
    plainToMarkdown,
    markdownToPlain,
    plainRangeToMarkdown,
    markdownRangeToPlain,
  };
}
