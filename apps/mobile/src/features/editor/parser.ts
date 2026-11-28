import type { MarkdownRange } from '@expensify/react-native-live-markdown';

function pushSyntax(
  ranges: MarkdownRange[],
  start: number,
  length: number,
  syntaxType?: 'opening' | 'closing',
) {
  'worklet';
  if (length <= 0) return;
  ranges.push(
    syntaxType
      ? { type: 'syntax', start, length, syntaxType }
      : { type: 'syntax', start, length },
  );
}

function parseInline(
  input: string,
  from: number,
  to: number,
  ranges: MarkdownRange[],
) {
  'worklet';
  let i = from;
  while (i < to) {
    const ch = input[i];

    // Escaped character
    if (ch === '\\' && i + 1 < to) {
      pushSyntax(ranges, i, 1);
      i += 2;
      continue;
    }

    // Inline code: `...`
    if (ch === '`') {
      const close = input.indexOf('`', i + 1);
      if (close !== -1 && close < to && close > i + 1) {
        pushSyntax(ranges, i, 1, 'opening');
        ranges.push({ type: 'code', start: i + 1, length: close - i - 1 });
        pushSyntax(ranges, close, 1, 'closing');
        i = close + 1;
        continue;
      }
    }

    // Link: [label](url)
    if (ch === '[') {
      const closeBracket = input.indexOf(']', i + 1);
      if (
        closeBracket !== -1 &&
        closeBracket + 1 < to &&
        input[closeBracket + 1] === '('
      ) {
        const closeParen = input.indexOf(')', closeBracket + 2);
        if (closeParen !== -1 && closeParen < to) {
          pushSyntax(ranges, i, 1, 'opening');
          if (closeBracket > i + 1) {
            ranges.push({
              type: 'link',
              start: i + 1,
              length: closeBracket - i - 1,
            });
          }
          pushSyntax(ranges, closeBracket, closeParen - closeBracket + 1, 'closing');
          i = closeParen + 1;
          continue;
        }
      }
    }

    // Strikethrough: ~~...~~
    if (ch === '~' && i + 1 < to && input[i + 1] === '~') {
      const close = input.indexOf('~~', i + 2);
      if (close !== -1 && close < to && close > i + 2) {
        pushSyntax(ranges, i, 2, 'opening');
        ranges.push({
          type: 'strikethrough',
          start: i + 2,
          length: close - i - 2,
        });
        parseInline(input, i + 2, close, ranges);
        pushSyntax(ranges, close, 2, 'closing');
        i = close + 2;
        continue;
      }
    }

    // Bold: **...** or __...__
    if (
      (ch === '*' || ch === '_') &&
      i + 1 < to &&
      input[i + 1] === ch
    ) {
      const marker = ch + ch;
      const close = input.indexOf(marker, i + 2);
      if (close !== -1 && close < to && close > i + 2) {
        pushSyntax(ranges, i, 2, 'opening');
        ranges.push({ type: 'bold', start: i + 2, length: close - i - 2 });
        parseInline(input, i + 2, close, ranges);
        pushSyntax(ranges, close, 2, 'closing');
        i = close + 2;
        continue;
      }
    }

    // Italic: *...* or _..._
    if (ch === '*' || ch === '_') {
      const prev = i > from ? input[i - 1] : ' ';
      const next = i + 1 < to ? input[i + 1] : ' ';
      const canOpen =
        next !== ' ' &&
        next !== '\t' &&
        (ch === '*' || prev === ' ' || prev === '\t' || prev === '(');
      if (canOpen) {
        let close = input.indexOf(ch, i + 1);
        while (close !== -1 && close < to) {
          if (
            close > i + 1 &&
            input[close - 1] !== ' ' &&
            input[close - 1] !== '\t' &&
            input[close - 1] !== '\\'
          ) {
            break;
          }
          close = input.indexOf(ch, close + 1);
        }
        if (close !== -1 && close < to) {
          pushSyntax(ranges, i, 1, 'opening');
          ranges.push({ type: 'italic', start: i + 1, length: close - i - 1 });
          parseInline(input, i + 1, close, ranges);
          pushSyntax(ranges, close, 1, 'closing');
          i = close + 1;
          continue;
        }
      }
    }

    i += 1;
  }
}

/**
 * Standard CommonMark / GFM worklet parser for `@expensify/react-native-live-markdown`.
 * Runs synchronously on the UI thread with zero external dependencies.
 */
export function parseMarkdown(input: string): MarkdownRange[] {
  'worklet';
  const ranges: MarkdownRange[] = [];
  if (!input) return ranges;

  const len = input.length;
  let lineStart = 0;
  let inCodeBlock = false;
  let codeBlockStart = -1;

  while (lineStart <= len) {
    let lineEnd = input.indexOf('\n', lineStart);
    if (lineEnd === -1) lineEnd = len;

    const line = input.slice(lineStart, lineEnd);
    const trimmed = line.trimStart();

    // Fenced code block delimiter: ```
    if (trimmed.startsWith('```')) {
      const fenceOffset = line.length - trimmed.length;
      if (!inCodeBlock) {
        inCodeBlock = true;
        pushSyntax(
          ranges,
          lineStart + fenceOffset,
          lineEnd - (lineStart + fenceOffset),
          'opening',
        );
        codeBlockStart = lineEnd < len ? lineEnd + 1 : lineEnd;
      } else {
        if (codeBlockStart !== -1 && lineStart > codeBlockStart) {
          const bodyEnd = lineStart > 0 && input[lineStart - 1] === '\n'
            ? lineStart - 1
            : lineStart;
          if (bodyEnd > codeBlockStart) {
            ranges.push({
              type: 'pre',
              start: codeBlockStart,
              length: bodyEnd - codeBlockStart,
            });
          }
        }
        pushSyntax(
          ranges,
          lineStart + fenceOffset,
          lineEnd - (lineStart + fenceOffset),
          'closing',
        );
        inCodeBlock = false;
        codeBlockStart = -1;
      }
      if (lineEnd === len) break;
      lineStart = lineEnd + 1;
      continue;
    }

    if (inCodeBlock) {
      if (lineEnd === len) {
        // Unclosed fence: style remaining text as code block
        if (codeBlockStart !== -1 && len > codeBlockStart) {
          ranges.push({
            type: 'pre',
            start: codeBlockStart,
            length: len - codeBlockStart,
          });
        }
        break;
      }
      lineStart = lineEnd + 1;
      continue;
    }

    let contentStart = lineStart;

    // Blockquotes: > or >> ...
    let quoteDepth = 0;
    let cursor = lineStart;
    while (cursor < lineEnd) {
      while (cursor < lineEnd && input[cursor] === ' ') cursor += 1;
      if (cursor < lineEnd && input[cursor] === '>') {
        quoteDepth += 1;
        const markerStart = cursor;
        cursor += 1;
        if (cursor < lineEnd && input[cursor] === ' ') cursor += 1;
        pushSyntax(ranges, markerStart, cursor - markerStart);
      } else {
        break;
      }
    }
    if (quoteDepth > 0) {
      if (lineEnd > lineStart) {
        ranges.push({
          type: 'blockquote',
          start: lineStart,
          length: lineEnd - lineStart,
          depth: quoteDepth,
        });
      }
      contentStart = cursor;
    }

    // Headings: # .. ###### followed by space
    let hashCount = 0;
    let hCursor = contentStart;
    while (hCursor < lineEnd && input[hCursor] === '#' && hashCount < 6) {
      hashCount += 1;
      hCursor += 1;
    }
    if (hashCount > 0 && hCursor < lineEnd && input[hCursor] === ' ') {
      const markerLen = hashCount + 1;
      pushSyntax(ranges, contentStart, markerLen);
      const textStart = contentStart + markerLen;
      if (lineEnd > textStart) {
        ranges.push({
          type: 'h1',
          start: textStart,
          length: lineEnd - textStart,
        });
        parseInline(input, textStart, lineEnd, ranges);
      }
      if (lineEnd === len) break;
      lineStart = lineEnd + 1;
      continue;
    }

    // Unordered list / task list / ordered list markers
    let listCursor = contentStart;
    while (listCursor < lineEnd && input[listCursor] === ' ') listCursor += 1;
    if (
      listCursor + 1 < lineEnd &&
      (input[listCursor] === '-' ||
        input[listCursor] === '*' ||
        input[listCursor] === '+') &&
      input[listCursor + 1] === ' '
    ) {
      let markerEnd = listCursor + 2;
      // Task list checkbox: - [ ] or - [x]
      if (
        markerEnd + 3 <= lineEnd &&
        input[markerEnd] === '[' &&
        (input[markerEnd + 1] === ' ' ||
          input[markerEnd + 1] === 'x' ||
          input[markerEnd + 1] === 'X') &&
        input[markerEnd + 2] === ']'
      ) {
        markerEnd += 3;
        if (markerEnd < lineEnd && input[markerEnd] === ' ') markerEnd += 1;
      }
      pushSyntax(ranges, listCursor, markerEnd - listCursor);
      contentStart = markerEnd;
    } else {
      let digitEnd = listCursor;
      while (
        digitEnd < lineEnd &&
        input[digitEnd] >= '0' &&
        input[digitEnd] <= '9'
      ) {
        digitEnd += 1;
      }
      if (
        digitEnd > listCursor &&
        digitEnd + 1 < lineEnd &&
        input[digitEnd] === '.' &&
        input[digitEnd + 1] === ' '
      ) {
        pushSyntax(ranges, listCursor, digitEnd + 2 - listCursor);
        contentStart = digitEnd + 2;
      }
    }

    // Inline formatting for remaining line content
    parseInline(input, contentStart, lineEnd, ranges);

    if (lineEnd === len) break;
    lineStart = lineEnd + 1;
  }

  return ranges;
}
