import { FormdApi, type CommentInboxItem } from '@formd/client';
import {
  type DocumentMeta,
  type Folder,
  type PresenceUser,
} from '@formd/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Files,
  FileText,
  Folder as FolderIcon,
  FolderPlus,
  Home,
  Inbox,
  Plus,
  Search,
  Settings,
  Star,
  Trash2,
  X,
} from 'lucide-react-native';
import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { DocumentEditor } from '../features/editor';
import { BackendContext } from '../lib/backend';
import { loadFavoriteIds, saveFavoriteIds } from '../lib/favorites';
import {
  createDefaultMobileProfile,
  getAvatarInitial,
  loadProfile,
  saveProfile,
} from '../lib/profile';
import { DocumentList, buildFolderNameMap } from './DocumentList';
import { ProfileInboxModal } from './ProfileInboxModal';
import { ServerSettings } from './ServerSettings';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  colors,
  radius,
} from './ui';

type ActiveView =
  | { kind: 'home' }
  | { kind: 'all' }
  | { kind: 'recent' }
  | { kind: 'uncategorized' }
  | { kind: 'folder'; folderId: string };

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function isRecentDoc(doc: DocumentMeta) {
  const ts = new Date(doc.updatedAt).getTime();
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts <= SEVEN_DAYS_MS;
}

function formatHostLabel(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export default function App() {
  const { url } = useContext(BackendContext);
  return <Workspace key={url} apiUrl={url} />;
}

function Workspace({ apiUrl }: { apiUrl: string }) {
  const insets = useSafeAreaInsets();
  const [profile, setProfile] = useState<PresenceUser>(() =>
    createDefaultMobileProfile(),
  );
  const [client] = useState(() => new FormdApi(apiUrl));
  const [showProfile, setShowProfile] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showCreateFolder, setShowCreateFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [inboxItems, setInboxItems] = useState<CommentInboxItem[]>([]);
  const [inboxLoading, setInboxLoading] = useState(false);

  const [activeView, setActiveView] = useState<ActiveView>({ kind: 'home' });
  const [query, setQuery] = useState('');
  const [favoritesExpanded, setFavoritesExpanded] = useState(true);
  const [foldersExpanded, setFoldersExpanded] = useState(true);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);

  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const [docs, setDocuments] = useState<DocumentMeta[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const { id, threadId } = useLocalSearchParams<{
    id?: string;
    threadId?: string;
  }>();
  const doc = docs.find((entry) => entry.id === id) || null;
  const [title, setTitle] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const contentGetterRef = useRef<() => string>(() => '');

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const folderNameById = useMemo(() => buildFolderNameMap(folders), [folders]);

  useEffect(() => {
    void loadFavoriteIds().then((ids) => {
      if (mounted.current) setFavoriteIds(ids);
    });
    void loadProfile().then((saved) => {
      if (!mounted.current) return;
      setProfile(saved);
    });
  }, []);

  const updateProfile = useCallback((next: PresenceUser) => {
    setProfile(next);
    void saveProfile(next);
  }, []);

  const loadInbox = useCallback(
    (userName: string) => {
      const trimmed = userName.trim();
      if (!trimmed) return;
      setInboxLoading(true);
      void client
        .commentInbox(trimmed)
        .then((items) => {
          if (mounted.current) setInboxItems(items);
        })
        .catch(() => {
          // Non-fatal: keep previous inbox state when offline
        })
        .finally(() => {
          if (mounted.current) setInboxLoading(false);
        });
    },
    [client],
  );

  useEffect(() => {
    if (id) return;
    const trimmed = profile.name.trim();
    if (!trimmed) return;
    let cancelled = false;
    void client
      .commentInbox(trimmed)
      .then((items) => {
        if (!cancelled && mounted.current) setInboxItems(items);
      })
      .catch(() => {
        // Non-fatal
      });
    return () => {
      cancelled = true;
    };
  }, [client, id, profile.name]);

  const toggleFavorite = useCallback((docId: string) => {
    setFavoriteIds((prev) => {
      const next = prev.includes(docId)
        ? prev.filter((item) => item !== docId)
        : [docId, ...prev];
      void saveFavoriteIds(next);
      return next;
    });
  }, []);

  const load = useCallback(() => {
    return Promise.all([
      client.list(),
      client.listFolders().catch(() => [] as Folder[]),
    ])
      .then(([docList, folderList]) => {
        if (!mounted.current) return;
        setDocuments(docList);
        setFolders(folderList);
      })
      .catch((error) => {
        if (mounted.current)
          Alert.alert('连接失败', `${String(error)}\nAPI: ${apiUrl}`);
      })
      .finally(() => {
        if (mounted.current) setLoading(false);
      });
  }, [apiUrl, client]);

  useEffect(() => {
    void load();
  }, [load]);

  const recentDocs = useMemo(() => docs.filter(isRecentDoc), [docs]);
  const uncategorizedDocs = useMemo(
    () => docs.filter((item) => !item.folderId),
    [docs],
  );
  const favoriteDocs = useMemo(
    () => docs.filter((item) => favoriteSet.has(item.id)),
    [docs, favoriteSet],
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

  const activeFolder = useMemo(() => {
    if (activeView.kind !== 'folder') return null;
    return folders.find((f) => f.id === activeView.folderId) ?? null;
  }, [activeView, folders]);

  const collectionDocs = useMemo(() => {
    switch (activeView.kind) {
      case 'all':
        return docs;
      case 'recent':
        return recentDocs;
      case 'uncategorized':
        return uncategorizedDocs;
      case 'folder':
        return docs.filter((item) => item.folderId === activeView.folderId);
      default:
        return docs;
    }
  }, [activeView, docs, recentDocs, uncategorizedDocs]);

  const collectionTitle = useMemo(() => {
    switch (activeView.kind) {
      case 'all':
        return '所有文档';
      case 'recent':
        return '最近编辑';
      case 'uncategorized':
        return '未分类';
      case 'folder':
        return activeFolder?.name || '文件夹';
      default:
        return '首页';
    }
  }, [activeView, activeFolder]);

  function openDocument(documentId: string, targetThreadId?: string) {
    router.push({
      pathname: '/document/[id]',
      params: targetThreadId
        ? { id: documentId, threadId: targetThreadId }
        : { id: documentId },
    });
  }

  async function create() {
    const targetFolderId =
      activeView.kind === 'folder' ? activeView.folderId : null;
    try {
      const created = await client.create('未命名文档', '', targetFolderId);
      if (!mounted.current) return;
      setDocuments((prev) => [created, ...prev]);
      openDocument(created.id);
    } catch (error) {
      if (mounted.current) Alert.alert('创建失败', String(error));
    }
  }

  async function handleCreateFolder() {
    const trimmed = newFolderName.trim();
    if (!trimmed || creatingFolder) return;
    setCreatingFolder(true);
    try {
      const created = await client.createFolder(trimmed);
      if (!mounted.current) return;
      setFolders((prev) => [...prev, created]);
      setNewFolderName('');
      setShowCreateFolder(false);
    } catch (error) {
      if (mounted.current) Alert.alert('创建文件夹失败', String(error));
    } finally {
      if (mounted.current) setCreatingFolder(false);
    }
  }

  function confirmDeleteFolder(folder: Folder) {
    Alert.alert(
      '删除文件夹',
      `确定删除「${folder.name}」吗？文件夹内的文档将被移至未分类。`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '删除',
          style: 'destructive',
          onPress: () => {
            void client
              .deleteFolder(folder.id)
              .then(() => {
                if (!mounted.current) return;
                if (
                  activeView.kind === 'folder' &&
                  activeView.folderId === folder.id
                ) {
                  setActiveView({ kind: 'home' });
                }
                void load();
              })
              .catch((error) => Alert.alert('删除失败', String(error)));
          },
        },
      ],
    );
  }

  async function rename() {
    if (!doc || title === undefined || title === doc.title) return;
    try {
      const updated = await client.rename(doc.id, title);
      setTitle(updated.title);
      setDocuments((prev) =>
        prev.map((entry) => (entry.id === updated.id ? updated : entry)),
      );
    } catch (error) {
      Alert.alert('保存失败', String(error));
    }
  }

  async function back() {
    await rename();
    router.replace('/');
    void load();
  }

  function remove() {
    if (!doc) return;
    Alert.alert('删除文档', '删除后无法恢复，是否继续？', [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: () => {
          void client
            .delete(doc.id)
            .then(() => {
              router.replace('/');
              void load();
            })
            .catch((error) => Alert.alert('删除失败', String(error)));
        },
      },
    ]);
  }

  if (id && !doc)
    return (
      <SafeAreaView style={styles.editorRoot}>
        <StatusBar style="dark" />
        <View style={styles.missingHeader}>
          <Button
            size="icon"
            variant="subtle"
            accessibilityLabel="返回文档列表"
            icon={<ChevronLeft size={20} color={colors.brand} strokeWidth={2.2} />}
            onPress={() => router.replace('/')}
          />
          <Text style={styles.missingTitle}>文档列表</Text>
        </View>
        <Text style={styles.missingBody}>
          {loading ? '正在加载文档…' : '文档不存在或连接失败，请返回列表重试。'}
        </Text>
      </SafeAreaView>
    );

  if (doc) {
    return (
      <SafeAreaView style={styles.editorRoot}>
        <StatusBar style="dark" />
        <KeyboardAvoidingView style={styles.flex} behavior="padding">
          <DocumentEditor
            key={doc.id}
            client={client}
            documentId={doc.id}
            user={profile}
            initialThreadId={threadId}
            title={title ?? doc.title}
            isFavorite={favoriteSet.has(doc.id)}
            contentGetterRef={contentGetterRef}
            onBack={() => void back()}
            onToggleFavorite={() => toggleFavorite(doc.id)}
            onShare={() =>
              void Share.share({
                message: contentGetterRef.current(),
                title: title ?? doc.title,
              })
            }
            onChangeTitle={setTitle}
            onBlurTitle={() => void rename()}
            onDelete={remove}
          />
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  const isSearching = query.trim().length > 0;
  const dockBottom = Math.max(insets.bottom, 12) + 8;

  return (
    <SafeAreaView style={styles.libraryRoot} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />

      {/* Top Bar: User Avatar (Feishu-style identity & inbox) + Pill Search */}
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

      {/* Main Content Area */}
      {isSearching ? (
        <View style={styles.flex}>
          <View style={styles.subHeader}>
            <Text style={styles.subHeaderTitle}>搜索结果</Text>
            <Text style={styles.subHeaderCount}>{searchResults.length}</Text>
          </View>
          <DocumentList
            docs={searchResults}
            folderNameById={folderNameById}
            favoriteIds={favoriteSet}
            loading={loading}
            emptyTitle="没有找到匹配的文档"
            emptySubtitle="换个关键词试试，或清空搜索。"
            onRefresh={() => {
              setLoading(true);
              void load();
            }}
            onOpen={openDocument}
            onToggleFavorite={toggleFavorite}
          />
        </View>
      ) : activeView.kind === 'home' ? (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.homeScrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={() => {
                setLoading(true);
                void load();
              }}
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
              onPress={() => setActiveView({ kind: 'all' })}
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
              onPress={() => setActiveView({ kind: 'recent' })}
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
                  onPress={() => setShowCreateFolder(true)}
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
                        setActiveView({ kind: 'folder', folderId: folder.id })
                      }
                      onLongPress={() => confirmDeleteFolder(folder)}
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
                  onPress={() => setActiveView({ kind: 'uncategorized' })}
                >
                  <Inbox size={19} color={colors.brandMuted} strokeWidth={1.7} />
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
      ) : (
        <View style={styles.flex}>
          <View style={styles.collectionHeader}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="返回首页"
              onPress={() => setActiveView({ kind: 'home' })}
              style={({ pressed }) => [
                styles.backChip,
                pressed && styles.pressedSurface,
              ]}
            >
              <ChevronLeft size={20} color={colors.text} strokeWidth={2} />
            </Pressable>
            <View style={styles.collectionTitleWrap}>
              <Text style={styles.collectionTitle} numberOfLines={1}>
                {collectionTitle}
              </Text>
              <Text style={styles.collectionCount}>
                {collectionDocs.length} 篇
              </Text>
            </View>
            {activeFolder && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="删除文件夹"
                onPress={() => confirmDeleteFolder(activeFolder)}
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
            folderNameById={
              activeView.kind === 'folder' ? undefined : folderNameById
            }
            favoriteIds={favoriteSet}
            loading={loading}
            emptyTitle={
              activeView.kind === 'recent'
                ? '最近 7 天暂无更新'
                : '这里还没有文档'
            }
            emptySubtitle="点击右下角「+」，开始写下新的一页。"
            onRefresh={() => {
              setLoading(true);
              void load();
            }}
            onOpen={openDocument}
            onToggleFavorite={toggleFavorite}
          />
        </View>
      )}

      {/* Craft-inspired Floating Dual-Pill Bottom Dock */}
      <View
        pointerEvents="box-none"
        style={[styles.dockWrap, { bottom: dockBottom }]}
      >
        <View style={styles.dockNavPill}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="首页"
            onPress={() => {
              setQuery('');
              setActiveView({ kind: 'home' });
            }}
            style={[
              styles.dockTab,
              activeView.kind === 'home' && !isSearching && styles.dockTabActive,
            ]}
          >
            <Home
              size={20}
              color={
                activeView.kind === 'home' && !isSearching
                  ? colors.accent
                  : colors.brandMuted
              }
              strokeWidth={1.9}
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="所有文档"
            onPress={() => {
              setQuery('');
              setActiveView({ kind: 'all' });
            }}
            style={[
              styles.dockTab,
              activeView.kind === 'all' && !isSearching && styles.dockTabActive,
            ]}
          >
            <Files
              size={20}
              color={
                activeView.kind === 'all' && !isSearching
                  ? colors.accent
                  : colors.brandMuted
              }
              strokeWidth={1.9}
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="最近编辑"
            onPress={() => {
              setQuery('');
              setActiveView({ kind: 'recent' });
            }}
            style={[
              styles.dockTab,
              activeView.kind === 'recent' &&
                !isSearching &&
                styles.dockTabActive,
            ]}
          >
            <Clock
              size={20}
              color={
                activeView.kind === 'recent' && !isSearching
                  ? colors.accent
                  : colors.brandMuted
              }
              strokeWidth={1.9}
            />
          </Pressable>
        </View>

        <View style={styles.dockActionPill}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="新建文件夹"
            onPress={() => setShowCreateFolder(true)}
            style={({ pressed }) => [
              styles.dockSecondaryBtn,
              pressed && styles.pressedSurface,
            ]}
          >
            <FolderPlus size={19} color={colors.brandMuted} strokeWidth={1.9} />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="新建文档"
            onPress={() => void create()}
            style={({ pressed }) => [
              styles.dockPrimaryBtn,
              pressed && styles.dockPrimaryBtnPressed,
            ]}
          >
            <Plus
              size={20}
              color={colors.brandForeground}
              strokeWidth={2.3}
            />
          </Pressable>
        </View>
      </View>

      {/* Create Folder Dialog */}
      <Dialog
        open={showCreateFolder}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !creatingFolder) {
            setShowCreateFolder(false);
            setNewFolderName('');
          }
        }}
      >
        <DialogContent closeOnOverlayPress={!creatingFolder}>
          <DialogTitle>新建文件夹</DialogTitle>
          <DialogDescription>
            用文件夹整理你的 Markdown 文档。
          </DialogDescription>
          <TextInput
            accessibilityLabel="文件夹名称"
            style={styles.dialogInput}
            value={newFolderName}
            onChangeText={setNewFolderName}
            placeholder="例如：工作笔记、灵感归档"
            placeholderTextColor={colors.textFooter}
            autoFocus
            editable={!creatingFolder}
            returnKeyType="done"
            onSubmitEditing={() => void handleCreateFolder()}
          />
          <View style={styles.dialogActions}>
            <Button
              label="取消"
              disabled={creatingFolder}
              onPress={() => {
                setShowCreateFolder(false);
                setNewFolderName('');
              }}
            />
            <Button
              variant="primary"
              label={creatingFolder ? '创建中…' : '创建'}
              disabled={creatingFolder || !newFolderName.trim()}
              onPress={() => void handleCreateFolder()}
            />
          </View>
        </DialogContent>
      </Dialog>

      <ProfileInboxModal
        visible={showProfile}
        profile={profile}
        apiHost={formatHostLabel(apiUrl)}
        inboxItems={inboxItems}
        inboxLoading={inboxLoading}
        onClose={() => setShowProfile(false)}
        onUpdateProfile={updateProfile}
        onRefreshInbox={() => loadInbox(profile.name)}
        onOpenInboxItem={(item) => openDocument(item.documentId, item.threadId)}
        onOpenSettings={() => setShowSettings(true)}
      />

      {showSettings && (
        <ServerSettings onClose={() => setShowSettings(false)} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  libraryRoot: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  editorRoot: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 10,
    backgroundColor: colors.canvas,
  },
  avatarBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  avatarInitial: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  avatarBadge: {
    position: 'absolute',
    top: -3,
    right: -4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    backgroundColor: colors.danger,
    borderWidth: 1.5,
    borderColor: colors.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBadgeText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  searchPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.inputBorder,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: colors.text,
    paddingVertical: 0,
  },
  topIconBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressedFade: {
    opacity: 0.75,
  },
  pressedSurface: {
    backgroundColor: colors.surface,
  },
  homeScrollContent: {
    paddingTop: 10,
    paddingBottom: 120,
  },
  pageTitle: {
    fontSize: 30,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.6,
    paddingHorizontal: 20,
    marginBottom: 16,
  },
  navGroup: {
    gap: 2,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  rowPressed: {
    backgroundColor: colors.surface,
  },
  navLabel: {
    flex: 1,
    fontSize: 17,
    fontWeight: '400',
    color: colors.text,
  },
  navCount: {
    fontSize: 15,
    fontWeight: '400',
    color: colors.textMeta,
  },
  sectionBlock: {
    marginTop: 26,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 6,
  },
  sectionTitlePress: {
    flex: 1,
    paddingVertical: 2,
  },
  sectionTitle: {
    fontSize: 13.5,
    fontWeight: '600',
    color: colors.text,
  },
  sectionActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sectionIconBtn: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionEmptyHint: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 6,
    fontSize: 14,
    fontStyle: 'italic',
    color: colors.textMeta,
  },
  sectionList: {
    marginTop: 4,
  },
  folderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 20,
    paddingVertical: 13,
  },
  folderLabel: {
    flex: 1,
    fontSize: 16.5,
    fontWeight: '400',
    color: colors.text,
  },
  rowHairline: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.borderSubtle,
    marginLeft: 54,
    marginRight: 20,
  },
  utilitySection: {
    marginTop: 28,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
  },
  utilityLabel: {
    flex: 1,
    fontSize: 16,
    color: colors.textMuted,
  },
  utilityMeta: {
    maxWidth: 160,
    fontSize: 12.5,
    color: colors.textFooter,
  },
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 10,
  },
  subHeaderTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  subHeaderCount: {
    fontSize: 13,
    color: colors.textMeta,
  },
  collectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 12,
  },
  backChip: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  collectionTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  collectionTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.4,
    flexShrink: 1,
  },
  collectionCount: {
    fontSize: 13,
    color: colors.textMeta,
  },
  dockWrap: {
    position: 'absolute',
    left: 18,
    right: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dockNavPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    padding: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 18,
    elevation: 6,
  },
  dockTab: {
    width: 54,
    height: 42,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockTabActive: {
    backgroundColor: colors.pillActive,
  },
  dockActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 18,
    elevation: 6,
  },
  dockSecondaryBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockPrimaryBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockPrimaryBtnPressed: {
    opacity: 0.82,
    transform: [{ scale: 0.95 }],
  },
  dialogInput: {
    color: colors.text,
    backgroundColor: colors.surface,
    borderColor: colors.inputBorder,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
  },
  dialogActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
  },
  missingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  missingTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  missingBody: {
    padding: 24,
    fontSize: 15,
    color: colors.textMuted,
  },
});
