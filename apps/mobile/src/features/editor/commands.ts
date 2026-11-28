export interface TextSelection {
  start: number;
  end: number;
}

export interface TextEditResult {
  text: string;
  selection: TextSelection;
}

export function wrapSelection(
  text: string,
  selection: TextSelection,
  before: string,
  after: string,
  placeholder = '文字',
): TextEditResult {
  const from = Math.max(0, Math.min(selection.start, selection.end, text.length));
  const to = Math.max(from, Math.min(Math.max(selection.start, selection.end), text.length));
  const selected = text.slice(from, to) || placeholder;
  const nextText = text.slice(0, from) + before + selected + after + text.slice(to);
  return {
    text: nextText,
    selection: {
      start: from + before.length,
      end: from + before.length + selected.length,
    },
  };
}

export function toggleLinePrefix(
  text: string,
  selection: TextSelection,
  prefix: string,
): TextEditResult {
  const cursor = Math.max(0, Math.min(selection.start, text.length));
  const lineStart = text.lastIndexOf('\n', cursor - 1) + 1;
  const hasPrefix = text.startsWith(prefix, lineStart);

  if (hasPrefix) {
    const nextText = text.slice(0, lineStart) + text.slice(lineStart + prefix.length);
    const shift = Math.min(prefix.length, cursor - lineStart);
    return {
      text: nextText,
      selection: {
        start: Math.max(lineStart, cursor - shift),
        end: Math.max(lineStart, selection.end - shift),
      },
    };
  }

  const nextText = text.slice(0, lineStart) + prefix + text.slice(lineStart);
  return {
    text: nextText,
    selection: {
      start: cursor + prefix.length,
      end: selection.end + prefix.length,
    },
  };
}
