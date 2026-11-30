import { StatusBar } from 'expo-status-bar';
import { ChevronLeft, Trash2 } from 'lucide-react-native';
import { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { goBack, openDocument, switchLibraryTab } from '../lib/navigation';
import { useWorkspace } from '../lib/workspace';
import { DocumentList, buildFolderNameMap } from './DocumentList';
import { LibraryDock, useCreateFolderDialog } from './LibraryDock';
import { styles } from './libraryStyles';
import { confirmDeleteFolder, isRecentDoc } from './libraryUtils';
import { colors } from './ui';

export type CollectionKind = 'all' | 'recent' | 'uncategorized' | 'folder';

export function CollectionScreen({
  kind,
  folderId,
}: {
  kind: CollectionKind;
  folderId?: string;
}) {
  const {
    docs,
    folders,
    loading,
    refresh,
    favoriteIds,
    toggleFavorite,
    createDocument,
    deleteFolder,
  } = useWorkspace();
  const { open: openCreateFolder, dialog: createFolderDialog } =
    useCreateFolderDialog();

  const isFolder = kind === 'folder';
  const folderNameById = useMemo(() => buildFolderNameMap(folders), [folders]);
  const activeFolder = isFolder
    ? (folders.find((f) => f.id === folderId) ?? null)
    : null;

  const collectionDocs = useMemo(() => {
    switch (kind) {
      case 'recent':
        return docs.filter(isRecentDoc);
      case 'uncategorized':
        return docs.filter((item) => !item.folderId);
      case 'folder':
        return docs.filter((item) => item.folderId === folderId);
      default:
        return docs;
    }
  }, [docs, kind, folderId]);

  const title =
    kind === 'all'
      ? '所有文档'
      : kind === 'recent'
        ? '最近编辑'
        : kind === 'uncategorized'
          ? '未分类'
          : activeFolder?.name || '文件夹';

  const activeTab = kind === 'all' || kind === 'recent' ? kind : null;

  async function create() {
    const created = await createDocument(isFolder ? (folderId ?? null) : null);
    if (created) openDocument(created.id);
  }

  return (
    <SafeAreaView style={styles.libraryRoot} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      <View style={styles.flex}>
        <View style={styles.collectionHeader}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="返回"
            hitSlop={8}
            onPress={goBack}
            style={({ pressed }) => [
              styles.backChip,
              pressed && styles.pressedSurface,
            ]}
          >
            <ChevronLeft size={20} color={colors.text} strokeWidth={2} />
          </Pressable>
          <View style={styles.collectionTitleWrap}>
            <Text style={styles.collectionTitle} numberOfLines={1}>
              {title}
            </Text>
            <Text style={styles.collectionCount}>
              {collectionDocs.length} 篇
            </Text>
          </View>
          {activeFolder && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="删除文件夹"
              onPress={() =>
                confirmDeleteFolder(activeFolder, async () => {
                  if (await deleteFolder(activeFolder.id)) goBack();
                })
              }
              style={({ pressed }) => [
                styles.topIconBtn,
                pressed && styles.pressedSurface,
              ]}
            >
              <Trash2 size={17} color={colors.textMuted} strokeWidth={1.8} />
            </Pressable>
          )}
        </View>

        <DocumentList
          docs={collectionDocs}
          folderNameById={isFolder ? undefined : folderNameById}
          favoriteIds={favoriteIds}
          loading={loading}
          emptyTitle={
            kind === 'recent' ? '最近 7 天暂无更新' : '这里还没有文档'
          }
          emptySubtitle="点击右下角「+」，开始写下新的一页。"
          onRefresh={() => void refresh()}
          onOpen={openDocument}
          onToggleFavorite={toggleFavorite}
        />
      </View>

      <LibraryDock
        active={activeTab}
        onTab={(tab) => switchLibraryTab(activeTab, tab)}
        onCreate={() => void create()}
        onCreateFolder={openCreateFolder}
      />
      {createFolderDialog}
    </SafeAreaView>
  );
}
