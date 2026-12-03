import * as vscode from 'vscode';
import { type Folder } from '@formd/shared';

export function formatRelativeTime(timestamp: number | string): string {
  const ms = typeof timestamp === 'number' ? timestamp : Date.parse(timestamp);
  if (Number.isNaN(ms)) return '';
  const diffSec = Math.round((ms - Date.now()) / 1000);
  const absSec = Math.abs(diffSec);
  const rtf = new Intl.RelativeTimeFormat(vscode.env.language, {
    style: 'short',
    numeric: 'auto',
  });
  if (absSec < 60) return rtf.format(0, 'second');
  if (absSec < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
  if (absSec < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
  if (absSec < 2592000) return rtf.format(Math.round(diffSec / 86400), 'day');
  return new Date(ms).toLocaleDateString(vscode.env.language, {
    month: 'short',
    day: 'numeric',
  });
}

export function folderPath(
  folders: ReadonlyMap<string, Folder>,
  id: string | null,
): Folder[] {
  const path: Folder[] = [];
  const seen = new Set<string>();
  while (id && !seen.has(id)) {
    seen.add(id);
    const folder = folders.get(id);
    if (!folder) break;
    path.unshift(folder);
    id = folder.parentId;
  }
  return path;
}
