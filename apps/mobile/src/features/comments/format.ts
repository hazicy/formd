import type { CommentThread } from '@formd/client';

export function formatRelativeTime(
  timestamp: number,
  now: number = Date.now(),
): string {
  const diffSec = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (diffSec < 60) return '刚刚';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} 小时前`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay} 天前`;
  return new Date(timestamp).toLocaleDateString('zh-CN', {
    month: 'short',
    day: 'numeric',
  });
}

export function collectRecentAuthors(
  threads: readonly CommentThread[],
  max = 3,
): string[] {
  const names: string[] = [];
  for (const thread of threads) {
    for (const msg of thread.messages) {
      if (!names.includes(msg.author)) names.push(msg.author);
      if (names.length >= max) return names;
    }
  }
  return names;
}
