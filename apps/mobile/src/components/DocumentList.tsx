import { FlatList, Pressable, Text } from 'react-native';
import { type DocumentMeta } from '@formd/shared';
import { workspaceStyles as s } from './workspaceStyles';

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
  return (
    <>
      <Text style={s.subtitle}>为每一个灵感留一页。</Text>
      <FlatList
        data={docs}
        keyExtractor={(item) => item.id}
        refreshing={loading}
        onRefresh={onRefresh}
        contentContainerStyle={{ padding: 20 }}
        ListEmptyComponent={
          <Text style={s.meta}>还没有文档，下拉刷新或新建一篇。</Text>
        }
        renderItem={({ item }) => (
          <Pressable style={s.card} onPress={() => onOpen(item.id)}>
            <Text style={s.cardTitle}>▤ {item.title}</Text>
            <Text style={s.meta}>
              {new Date(item.updatedAt).toLocaleString()}
            </Text>
          </Pressable>
        )}
      />
    </>
  );
}
