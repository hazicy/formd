import { FormdApi } from '@formd/client';
import { type DocumentMeta } from '@formd/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ChevronLeft, Plus, Server } from 'lucide-react-native';
import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DocumentEditor } from '../features/editor';
import { BackendContext } from '../lib/backend';
import { DocumentList } from './DocumentList';
import { ServerSettings } from './ServerSettings';
import { Button, colors, radius } from './ui';

export default function App() {
  const { url } = useContext(BackendContext);
  return <Workspace key={url} apiUrl={url} />;
}

function Workspace({ apiUrl }: { apiUrl: string }) {
  const [client] = useState(() => new FormdApi(apiUrl));
  const [showSettings, setShowSettings] = useState(false);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const [docs, setDocuments] = useState<DocumentMeta[]>([]);
  const { id } = useLocalSearchParams<{ id?: string }>();
  const doc = docs.find((entry) => entry.id === id) || null;
  const [title, setTitle] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const contentGetterRef = useRef<() => string>(() => '');

  const load = useCallback(() => {
    return client
      .list()
      .then((data) => {
        if (mounted.current) setDocuments(data);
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

  function openDocument(documentId: string) {
    router.push({ pathname: '/document/[id]', params: { id: documentId } });
  }

  async function create() {
    try {
      const created = await client.create();
      if (!mounted.current) return;
      setDocuments((prev) => [created, ...prev]);
      openDocument(created.id);
    } catch (error) {
      if (mounted.current) Alert.alert('创建失败', String(error));
    }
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
            title={title ?? doc.title}
            contentGetterRef={contentGetterRef}
            onBack={() => void back()}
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

  return (
    <SafeAreaView style={styles.libraryRoot}>
      <StatusBar style="dark" />
      <View style={styles.libraryHeader}>
        <View>
          <Text style={styles.brand}>Formd.</Text>
          <Text style={styles.tagline}>为每一个灵感留一页</Text>
        </View>
        {Platform.OS === 'android' && (
          <Button
            size="icon"
            variant="subtle"
            accessibilityLabel="服务器设置"
            icon={<Server size={18} color={colors.brandMuted} strokeWidth={2} />}
            onPress={() => setShowSettings(true)}
          />
        )}
      </View>

      <DocumentList
        docs={docs}
        loading={loading}
        onRefresh={() => {
          setLoading(true);
          void load();
        }}
        onOpen={openDocument}
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="新建文档"
        onPress={() => void create()}
        style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
      >
        <Plus size={19} color={colors.brandForeground} strokeWidth={2.4} />
        <Text style={styles.fabLabel}>新建</Text>
      </Pressable>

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
  libraryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingTop: 14,
    paddingBottom: 14,
  },
  brand: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.5,
  },
  tagline: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 2,
  },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.brand,
    paddingHorizontal: 18,
    paddingVertical: 13,
    borderRadius: radius.pill,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 14,
    elevation: 6,
  },
  fabPressed: {
    opacity: 0.82,
    transform: [{ scale: 0.97 }],
  },
  fabLabel: {
    color: colors.brandForeground,
    fontSize: 15,
    fontWeight: '600',
  },
  missingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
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
