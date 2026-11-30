import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Files,
  FileText,
  Folder as FolderIcon,
  Inbox,
  Plus,
  Search,
  Settings,
  Star,
  X,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getAvatarInitial } from '../lib/profile';
import { openDocument, switchLibraryTab } from '../lib/navigation';
import { useWorkspace } from '../lib/workspace';
import { DocumentList, buildFolderNameMap } from './DocumentList';
import { LibraryDock, useCreateFolderDialog } from './LibraryDock';
import { styles } from './libraryStyles';
import { ProfileInboxModal } from './ProfileInboxModal';
import { ServerSettings } from './ServerSettings';
import { colors } from './ui';
import {
  confirmDeleteFolder,
  formatHostLabel,
  isRecentDoc,
} from './libraryUtils';

export default function HomeScreen() {
  const {
    apiUrl,
    docs,
    folders,
    loading,
    refresh,
    favoriteIds,
    toggleFavorite,
    profile,
    updateProfile,
    inboxItems,
    inboxLoading,
    loadInbox,
    createDocument,
    deleteFolder,
  } = useWorkspace();
  const [showProfile, setShowProfile] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [query, setQuery] = useState('');
  const [favoritesExpanded, setFavoritesExpanded] = useState(true);
  const [foldersExpanded, setFoldersExpanded] = useState(true);
  const { open: openCreateFolder, dialog: createFolderDialog } =
    useCreateFolderDialog();

  const folderNameById = useMemo(() => buildFolderNameMap(folders), [folders]);
  const recentDocs = useMemo(() => docs.filter(isRecentDoc), [docs]);
  const uncategorizedDocs = useMemo(
    () => docs.filter((item) => !item.folderId),
    [docs],
  );
  const favoriteDocs = useMemo(
    () => docs.filter((item) => favoriteIds.has(item.id)),
    [docs, favoriteIds],
  );
  const folderDocCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of docs) {
      if (item.folderId) {
        counts.set(item.folderId, (counts.get(item.folderId) ?? 0) + 1);
      }
    }
    return counts;
  }, [docs]);
  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return docs.filter((entry) => entry.title.toLowerCase().includes(q));
  }, [docs, query]);

  const isSearching = query.trim().length > 0;

  async function create() {
    const created = await createDocument(null);
    if (created) openDocument(created.id);
  }

  return (
    <SafeAreaView style={styles.libraryRoot} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />

      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`个人资料与讨论（${profile.name}）`}
          onPress={() => {
            setShowProfile(true);
            loadInbox(profile.name);
          }}
          style={({ pressed }) => [
            styles.avatarBtn,
            { backgroundColor: profile.color },
            pressed && styles.pressedFade,
          ]}
        >
          <Text style={styles.avatarInitial}>
            {getAvatarInitial(profile.name)}
          </Text>
          {inboxItems.length > 0 && (
            <View style={styles.avatarBadge}>
              <Text style={styles.avatarBadgeText}>
                {inboxItems.length > 9 ? '9+' : inboxItems.length}
              </Text>
            </View>
          )}
        </Pressable>

        <View style={styles.searchPill}>
          <Search size={16} color={colors.textMeta} strokeWidth={2} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder="打开"
            placeholderTextColor={colors.textMeta}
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
      </View>

      {isSearching ? (
        <View style={styles.flex}>
          <View style={styles.subHeader}>
            <Text style={styles.subHeaderTitle}>搜索结果</Text>
            <Text style={styles.subHeaderCount}>{searchResults.length}</Text>
          </View>
          <DocumentList
            docs={searchResults}
            folderNameById={folderNameById}
            favoriteIds={favoriteIds}
            loading={loading}
            emptyTitle="没有找到匹配的文档"
            emptySubtitle="换个关键词试试，或清空搜索。"
            onRefresh={() => void refresh()}
            onOpen={openDocument}
            onToggleFavorite={toggleFavorite}
          />
        </View>
      ) : (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.homeScrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={() => void refresh()}
              tintColor={colors.textMeta}
            />
          }
        >
          <Text style={styles.pageTitle}>首页</Text>

          {/* Primary Navigation Rows */}
          <View style={styles.navGroup}>
            <Pressable
              style={({ pressed }) => [
                styles.navRow,
                pressed && styles.rowPressed,
              ]}
              onPress={() => switchLibraryTab('home', 'all')}
            >
              <Files size={20} color={colors.brandMuted} strokeWidth={1.7} />
              <Text style={styles.navLabel}>所有文档</Text>
              <Text style={styles.navCount}>{docs.length}</Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.navRow,
                pressed && styles.rowPressed,
              ]}
              onPress={() => switchLibraryTab('home', 'recent')}
            >
              <Clock size={20} color={colors.brandMuted} strokeWidth={1.7} />
              <Text style={styles.navLabel}>最近编辑</Text>
              <Text style={styles.navCount}>{recentDocs.length}</Text>
            </Pressable>
          </View>

          {/* Collapsible Section: 收藏 */}
          <View style={styles.sectionBlock}>
            <Pressable
              style={styles.sectionHeader}
              onPress={() => setFavoritesExpanded((prev) => !prev)}
            >
              <Text style={styles.sectionTitle}>收藏</Text>
              <View style={styles.sectionActions}>
                {favoritesExpanded ? (
                  <ChevronDown
                    size={16}
                    color={colors.textMuted}
                    strokeWidth={1.8}
                  />
                ) : (
                  <ChevronRight
                    size={16}
                    color={colors.textMuted}
                    strokeWidth={1.8}
                  />
                )}
              </View>
            </Pressable>

            {favoritesExpanded &&
              (favoriteDocs.length === 0 ? (
                <Text style={styles.sectionEmptyHint}>
                  收藏文档以便快速访问
                </Text>
              ) : (
                <View style={styles.sectionList}>
                  {favoriteDocs.map((item, idx) => (
                    <View key={item.id}>
                      {idx > 0 && <View style={styles.rowHairline} />}
                      <Pressable
                        style={({ pressed }) => [
                          styles.folderRow,
                          pressed && styles.rowPressed,
                        ]}
                        onPress={() => openDocument(item.id)}
                      >
                        <FileText
                          size={18}
                          color={colors.brandMuted}
                          strokeWidth={1.7}
                        />
                        <Text style={styles.folderLabel} numberOfLines={1}>
                          {item.title || '无标题文档'}
                        </Text>
                        <Pressable
                          hitSlop={10}
                          onPress={() => toggleFavorite(item.id)}
                          accessibilityLabel="取消收藏"
                        >
                          <Star
                            size={15}
                            color={colors.star}
                            fill={colors.star}
                            strokeWidth={1.8}
                          />
                        </Pressable>
                      </Pressable>
                    </View>
                  ))}
                </View>
              ))}
          </View>

          {/* Collapsible Section: 文件夹 */}
          <View style={styles.sectionBlock}>
            <View style={styles.sectionHeader}>
              <Pressable
                style={styles.sectionTitlePress}
                onPress={() => setFoldersExpanded((prev) => !prev)}
              >
                <Text style={styles.sectionTitle}>文件夹</Text>
              </Pressable>
              <View style={styles.sectionActions}>
                <Pressable
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="新建文件夹"
                  onPress={() => openCreateFolder()}
                  style={({ pressed }) => [
                    styles.sectionIconBtn,
                    pressed && styles.pressedSurface,
                  ]}
                >
                  <Plus size={16} color={colors.textMuted} strokeWidth={1.9} />
                </Pressable>
                <Pressable
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={
                    foldersExpanded ? '收起文件夹' : '展开文件夹'
                  }
                  onPress={() => setFoldersExpanded((prev) => !prev)}
                  style={({ pressed }) => [
                    styles.sectionIconBtn,
                    pressed && styles.pressedSurface,
                  ]}
                >
                  {foldersExpanded ? (
                    <ChevronDown
                      size={16}
                      color={colors.textMuted}
                      strokeWidth={1.8}
                    />
                  ) : (
                    <ChevronRight
                      size={16}
                      color={colors.textMuted}
                      strokeWidth={1.8}
                    />
                  )}
                </Pressable>
              </View>
            </View>

            {foldersExpanded && (
              <View style={styles.sectionList}>
                {folders.map((folder) => (
                  <View key={folder.id}>
                    <Pressable
                      style={({ pressed }) => [
                        styles.folderRow,
                        pressed && styles.rowPressed,
                      ]}
                      onPress={() =>
                        router.push({
                          pathname: '/folder/[id]',
                          params: { id: folder.id },
                        })
                      }
                      onLongPress={() =>
                        confirmDeleteFolder(folder, () =>
                          deleteFolder(folder.id),
                        )
                      }
                    >
                      <FolderIcon
                        size={19}
                        color={colors.brandMuted}
                        strokeWidth={1.7}
                      />
                      <Text style={styles.folderLabel} numberOfLines={1}>
                        {folder.name}
                      </Text>
                      <Text style={styles.navCount}>
                        {folderDocCounts.get(folder.id) ?? 0}
                      </Text>
                    </Pressable>
                    <View style={styles.rowHairline} />
                  </View>
                ))}

                <Pressable
                  style={({ pressed }) => [
                    styles.folderRow,
                    pressed && styles.rowPressed,
                  ]}
                  onPress={() =>
                    router.push({
                      pathname: '/collection/[kind]',
                      params: { kind: 'uncategorized' },
                    })
                  }
                >
                  <Inbox
                    size={19}
                    color={colors.brandMuted}
                    strokeWidth={1.7}
                  />
                  <Text style={styles.folderLabel}>未分类</Text>
                  <Text style={styles.navCount}>
                    {uncategorizedDocs.length}
                  </Text>
                </Pressable>
              </View>
            )}
          </View>

          {/* Bottom Utility Section: 设置 */}
          <View style={styles.utilitySection}>
            <Pressable
              style={({ pressed }) => [
                styles.navRow,
                pressed && styles.rowPressed,
              ]}
              onPress={() => setShowSettings(true)}
            >
              <Settings size={19} color={colors.brandMuted} strokeWidth={1.7} />
              <Text style={styles.utilityLabel}>设置</Text>
              <Text style={styles.utilityMeta} numberOfLines={1}>
                {formatHostLabel(apiUrl)}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      )}

      <LibraryDock
        active={isSearching ? null : 'home'}
        onTab={(tab) => {
          setQuery('');
          switchLibraryTab('home', tab);
        }}
        onCreate={() => void create()}
        onCreateFolder={openCreateFolder}
      />

      {createFolderDialog}

      <ProfileInboxModal
        visible={showProfile}
        profile={profile}
        apiHost={formatHostLabel(apiUrl)}
        inboxItems={inboxItems}
        inboxLoading={inboxLoading}
        onClose={() => setShowProfile(false)}
        onUpdateProfile={updateProfile}
        onRefreshInbox={() => loadInbox(profile.name)}
        onOpenInboxItem={(item) => {
          setShowProfile(false);
          openDocument(item.documentId, item.threadId);
        }}
        onOpenSettings={() => setShowSettings(true)}
      />

      {showSettings && (
        <ServerSettings onClose={() => setShowSettings(false)} />
      )}
    </SafeAreaView>
  );
}
