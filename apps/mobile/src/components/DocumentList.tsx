import { type DocumentMeta } from '@formd/shared';
import { ChevronRight, FileText, Search, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { colors, radius } from './ui';

function formatUpdatedAt(iso: string) {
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
  loading,
  onRefresh,
  onOpen,
}: {
  docs: DocumentMeta[];
  loading: boolean;
  onRefresh: () => void;
  onOpen: (id: string) => void;
}) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return docs;
    return docs.filter((doc) => doc.title.toLowerCase().includes(q));
  }, [docs, query]);

  return (
    <View style={styles.container}>
      <View style={styles.searchWrap}>
        <Search size={16} color={colors.textMeta} strokeWidth={2} />
        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder="搜索文档…"
          placeholderTextColor={colors.textFooter}
          returnKeyType="search"
          autoCapitalize="none"
          autoCorrect={false}
        />
        {query.length > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="清空搜索"
            hitSlop={8}
            onPress={() => setQuery('')}
          >
            <X size={15} color={colors.textMeta} strokeWidth={2} />
          </Pressable>
        )}
      </View>

      <View style={styles.sectionBar}>
        <Text style={styles.sectionTitle}>全部文档</Text>
        <Text style={styles.sectionCount}>{filtered.length} 篇</Text>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        refreshing={loading}
        onRefresh={onRefresh}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={styles.emptyCard}>
            <View style={styles.emptyIcon}>
              <FileText size={22} color={colors.brandMuted} strokeWidth={1.6} />
            </View>
            <Text style={styles.emptyTitle}>
              {query.trim() ? '没有找到匹配的文档' : '还没有文档'}
            </Text>
            <Text style={styles.emptySubtitle}>
              {query.trim()
                ? '换个关键词试试，或清空搜索。'
                : '点击右下角「新建」，写下第一页灵感。'}
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
            onPress={() => onOpen(item.id)}
          >
            <View style={styles.cardIcon}>
              <FileText size={18} color={colors.brandMuted} strokeWidth={1.8} />
            </View>
            <View style={styles.cardBody}>
              <Text style={styles.cardTitle} numberOfLines={1}>
                {item.title || '无标题文档'}
              </Text>
              <Text style={styles.cardMeta}>
                {formatUpdatedAt(item.updatedAt)}
              </Text>
            </View>
            <ChevronRight size={16} color={colors.textFooter} strokeWidth={2} />
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 18,
    marginTop: 4,
    marginBottom: 14,
    paddingHorizontal: 14,
    height: 42,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: colors.text,
    paddingVertical: 0,
  },
  sectionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.4,
    color: colors.textMuted,
  },
  sectionCount: {
    fontSize: 12,
    color: colors.textMeta,
  },
  listContent: {
    paddingHorizontal: 18,
    paddingBottom: 96,
    gap: 10,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 1,
  },
  cardPressed: {
    backgroundColor: colors.surface,
  },
  cardIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    flex: 1,
    gap: 3,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.textCard,
  },
  cardMeta: {
    fontSize: 12,
    color: colors.textMeta,
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: 40,
    paddingHorizontal: 24,
    backgroundColor: colors.bg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
    marginTop: 8,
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
