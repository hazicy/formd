import { ChevronLeft, Plus, Server, Share2 } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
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
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { FormdApi, type DocumentSession } from '@formd/client';
import { type DocumentMeta } from '@formd/shared';
import { BackendContext } from '../lib/backend';
import { DocumentEditor } from './DocumentEditor';
import { DocumentList } from './DocumentList';
import { ServerSettings } from './ServerSettings';
import { Button, colors } from './ui';
import { workspaceStyles as s } from './workspaceStyles';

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
  const [content, setContent] = useState('');
  const [status, setStatus] = useState('connecting');
  const [preview, setPreview] = useState(false);
  const [loading, setLoading] = useState(true);
  const session = useRef<DocumentSession | null>(null);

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

  useEffect(() => {
    if (!id) return;
    const active = client.connect(id);
    session.current = active;
    const update = () => {
      setContent(active.text.toString());
      setStatus(active.status);
    };
    const unsubscribe = active.subscribe(update);
    return () => {
      unsubscribe();
      active.destroy();
      session.current = null;
    };
  }, [client, id]);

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
      <SafeAreaView style={s.root}>
        <View style={s.header}>
          <Pressable style={s.brandRow} onPress={() => router.replace('/')}>
            <ChevronLeft size={22} color={colors.brand} strokeWidth={2.2} />
            <Text style={s.brand}>文档列表</Text>
          </Pressable>
        </View>
        <Text style={s.subtitle}>
          {loading ? '正在加载文档…' : '文档不存在或连接失败，请返回列表重试。'}
        </Text>
      </SafeAreaView>
    );

  return (
    <SafeAreaView style={s.root}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        style={s.root}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={s.header}>
          <Pressable
            style={s.brandRow}
            onPress={() => {
              if (doc) void back();
            }}
          >
            {doc && (
              <ChevronLeft size={22} color={colors.brand} strokeWidth={2.2} />
            )}
            <Text style={s.brand}>{doc ? '文档列表' : 'Formd.'}</Text>
          </Pressable>
          <View style={s.headerActions}>
            {!doc && Platform.OS === 'android' && (
              <Button
                label="服务器"
                icon={<Server size={16} color={colors.brand} strokeWidth={2} />}
                onPress={() => setShowSettings(true)}
              />
            )}
            <Button
              label={doc ? '导出内容' : '新建'}
              icon={
                doc ? (
                  <Share2 size={16} color={colors.brand} strokeWidth={2} />
                ) : (
                  <Plus size={16} color={colors.brand} strokeWidth={2.2} />
                )
              }
              onPress={() => {
                if (doc)
                  void Share.share({
                    message: content,
                    title: title ?? doc.title,
                  });
                else void create();
              }}
            />
          </View>
        </View>
        {doc ? (
          <DocumentEditor
            title={title ?? doc.title}
            content={content}
            status={status}
            preview={preview}
            onChangeTitle={setTitle}
            onBlurTitle={() => void rename()}
            onTogglePreview={() => setPreview((value) => !value)}
            onDelete={remove}
            onChangeContent={(value) => session.current?.replace(value)}
          />
        ) : (
          <DocumentList
            docs={docs}
            loading={loading}
            onRefresh={() => {
              setLoading(true);
              void load();
            }}
            onOpen={openDocument}
          />
        )}
      </KeyboardAvoidingView>
      {showSettings && !doc && (
        <ServerSettings onClose={() => setShowSettings(false)} />
      )}
    </SafeAreaView>
  );
}
