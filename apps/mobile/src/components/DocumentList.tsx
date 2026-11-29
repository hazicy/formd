import { type DocumentMeta, type Folder } from '@formd/shared';
import { FileText, Star } from 'lucide-react-native';
import { type ReactElement } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { colors, radius } from './ui';

export function formatUpdatedAt(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return `今天 ${date.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  }
  return date.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
  });
}

export function DocumentList({
  docs,
  folderNameById,
  favoriteIds,
  loading,
  emptyTitle = '还没有文档',
  emptySubtitle = '点击右下角「+」，开始写下第一页。',
  listHeader,
  onRefresh,
  onOpen,
  onToggleFavorite,
}: {
  docs: DocumentMeta[];
  folderNameById?: ReadonlyMap<string, string>;
  favoriteIds?: ReadonlySet<string>;
  loading: boolean;
  emptyTitle?: string;
  emptySubtitle?: string;
  listHeader?: ReactElement;
  onRefresh: () => void;
  onOpen: (id: string) => void;
  onToggleFavorite?: (id: string) => void;
}) {
  return (
    <FlatList
      data={docs}
      keyExtractor={(item) => item.id}
      refreshing={loading}
      onRefresh={onRefresh}
      ListHeaderComponent={listHeader}
      contentContainerStyle={styles.listContent}
      showsVerticalScrollIndicator={false}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      ListEmptyComponent={
        <View style={styles.emptyWrap}>
          <View style={styles.emptyIcon}>
            <FileText size={22} color={colors.textMeta} strokeWidth={1.6} />
          </View>
          <Text style={styles.emptyTitle}>{emptyTitle}</Text>
          <Text style={styles.emptySubtitle}>{emptySubtitle}</Text>
        </View>
      }
      renderItem={({ item }) => {
        const isFav = favoriteIds?.has(item.id) ?? false;
        const folderName = item.folderId
          ? folderNameById?.get(item.folderId)
          : undefined;
        const updatedLabel = formatUpdatedAt(item.updatedAt);

        return (
          <Pressable
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            onPress={() => onOpen(item.id)}
          >
            <View style={styles.iconBox}>
              <FileText size={17} color={colors.brandMuted} strokeWidth={1.8} />
            </View>
            <View style={styles.body}>
              <Text style={styles.title} numberOfLines={1}>
                {item.title || '无标题文档'}
              </Text>
              <Text style={styles.meta} numberOfLines={1}>
                {folderName ? `${updatedLabel} · ${folderName}` : updatedLabel}
              </Text>
            </View>
            {onToggleFavorite && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={isFav ? '取消收藏' : '收藏文档'}
                hitSlop={10}
                onPress={() => onToggleFavorite(item.id)}
                style={({ pressed }) => [
                  styles.starBtn,
                  pressed && styles.starBtnPressed,
                ]}
              >
                <Star
                  size={16}
                  color={isFav ? colors.star : colors.textFooter}
                  fill={isFav ? colors.star : 'transparent'}
                  strokeWidth={1.8}
                />
              </Pressable>
            )}
          </Pressable>
        );
      }}
    />
  );
}

export function buildFolderNameMap(folders: readonly Folder[]) {
  const map = new Map<string, string>();
  for (const folder of folders) {
    map.set(folder.id, folder.name);
  }
  return map;
}

const styles = StyleSheet.create({
  listContent: {
    paddingBottom: 116,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 13,
    backgroundColor: 'transparent',
  },
  rowPressed: {
    backgroundColor: colors.surface,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.borderSubtle,
    marginLeft: 66,
    marginRight: 20,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    gap: 3,
  },
  title: {
    fontSize: 16,
    fontWeight: '500',
    color: colors.textCard,
  },
  meta: {
    fontSize: 12.5,
    color: colors.textMeta,
  },
  starBtn: {
    padding: 6,
    borderRadius: radius.pill,
  },
  starBtnPressed: {
    backgroundColor: colors.surfaceStrong,
  },
  emptyWrap: {
    alignItems: 'center',
    paddingVertical: 56,
    paddingHorizontal: 32,
    gap: 8,
  },
  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  emptySubtitle: {
    fontSize: 13,
    color: colors.textMeta,
    textAlign: 'center',
    lineHeight: 19,
  },
});
