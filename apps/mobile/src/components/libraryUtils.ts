import { type DocumentMeta, type Folder } from '@formd/shared';
import { Alert } from 'react-native';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export function isRecentDoc(doc: DocumentMeta) {
  const ts = new Date(doc.updatedAt).getTime();
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts <= SEVEN_DAYS_MS;
}

export function formatHostLabel(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export function confirmDeleteFolder(
  folder: Folder,
  onConfirm: () => void | Promise<unknown>,
) {
  Alert.alert(
    '删除文件夹',
    `确定删除「${folder.name}」吗？文件夹内的文档将被移至未分类。`,
    [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: () => void onConfirm() },
    ],
  );
}
