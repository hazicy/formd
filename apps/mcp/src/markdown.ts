export interface MarkdownHeading {
  level: number;
  title: string;
  line: number;
}

export interface MarkdownSlice {
  content: string;
  startLine: number;
  endLine: number;
  totalLines: number;
}

export interface MarkdownMatch {
  line: number;
  text: string;
}

export function extractOutline(markdown: string): MarkdownHeading[] {
  const lines = markdown.split(/\r?\n/);
  const headings: MarkdownHeading[] = [];
  let inFence = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (/^\s*(?:```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }

    if (inFence) continue;
    const match = /^(#{1,6})\s+(.+?)\s*#*$/.exec(line);

    if (match) {
      headings.push({
        level: match[1].length,
        title: match[2].trim(),
        line: i + 1,
      });
    }
  }

  return headings;
}

export function readLines(
  markdown: string,
  startLine?: number,
  endLine?: number,
): MarkdownSlice {
  const lines = markdown.split(/\r?\n/);
  const totalLines = lines.length;
  const start = Math.max(1, Math.min(startLine ?? 1, totalLines));
  const end = Math.max(start, Math.min(endLine ?? totalLines, totalLines));

  return {
    content: lines.slice(start - 1, end).join("\n"),
    startLine: start,
    endLine: end,
    totalLines,
  };
}

export function searchInMarkdown(
  markdown: string,
  query: string,
  maxMatches = 10,
): MarkdownMatch[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const lines = markdown.split(/\r?\n/);
  const matches: MarkdownMatch[] = [];

  for (let i = 0; i < lines.length; i++) {
    if (lines[i].toLowerCase().includes(needle)) {
      matches.push({ line: i + 1, text: lines[i].trim().slice(0, 200) });
      if (matches.length >= maxMatches) break;
    }
  }

  return matches;
}

export function offsetToLine(markdown: string, offset: number): number {
  let line = 1;
  const limit = Math.min(offset, markdown.length);

  for (let i = 0; i < limit; i++) {
    if (markdown.charCodeAt(i) === 10) line++;
  }

  return line;
}
