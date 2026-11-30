import { type DocumentMeta } from '@formd/shared';
import { useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ChevronLeft } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  KeyboardAvoidingView,
  Share,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DocumentEditor } from '../features/editor';
import { goBack } from '../lib/navigation';
import { useWorkspace } from '../lib/workspace';
import { styles } from './libraryStyles';
import { Button, colors } from './ui';

export default function DocumentScreen() {
  const { id, threadId } = useLocalSearchParams<{
    id: string;
    threadId?: string;
  }>();
  const {
    client,
    docs,
    loading,
    profile,
    favoriteIds,
    toggleFavorite,
    renameDocument,
    deleteDocument,
  } = useWorkspace();

  // Keep the last known doc so the screen doesn't flash "not found" while it
  // animates out after the document is deleted from the shared list.
  const found = docs.find((entry) => entry.id === id) ?? null;
  const [lastDoc, setLastDoc] = useState<DocumentMeta | null>(found);
  if (found && found !== lastDoc) setLastDoc(found);
  const doc = found ?? (lastDoc?.id === id ? lastDoc : null);

  const [title, setTitle] = useState<string | undefined>();
  const contentGetterRef = useRef<() => string>(() => '');

  // Always-fresh view of what needs saving, readable from stable listeners.
  const pendingRef = useRef<{ id: string; title: string } | null>(null);
  const deletedRef = useRef(false);
  const pending =
    doc && title !== undefined && title !== doc.title
      ? { id: doc.id, title }
      : null;
  const pendingId = pending?.id;
  const pendingTitle = pending?.title;
  useEffect(() => {
    pendingRef.current =
      pendingId !== undefined && pendingTitle !== undefined
        ? { id: pendingId, title: pendingTitle }
        : null;
  }, [pendingId, pendingTitle]);

  function saveTitle() {
    const pending = pendingRef.current;
    if (!pending || deletedRef.current) return;
    void renameDocument(pending.id, pending.title);
  }
  const saveTitleRef = useRef(saveTitle);
  useEffect(() => {
    saveTitleRef.current = saveTitle;
  });

  // Persist the title on every way out of this screen (header button, iOS
  // edge swipe, Android system back) by saving on unmount. The provider lives
  // above the stack, so the request outlives the screen and never blocks the
  // transition.
  useEffect(() => () => saveTitleRef.current(), []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') saveTitleRef.current();
    });
    return () => sub.remove();
  }, []);

  function remove() {
    if (!doc) return;
    Alert.alert('删除文档', '删除后无法恢复，是否继续？', [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: () => {
          deletedRef.current = true;
          void deleteDocument(doc.id).then((ok) => {
            if (ok) goBack();
            else deletedRef.current = false;
          });
        },
      },
    ]);
  }

  if (!doc)
    return (
      <SafeAreaView style={styles.editorRoot}>
        <StatusBar style="dark" />
        <View style={styles.missingHeader}>
          <Button
            size="icon"
            variant="subtle"
            accessibilityLabel="返回"
            hitSlop={8}
            icon={
              <ChevronLeft size={20} color={colors.brand} strokeWidth={2.2} />
            }
            onPress={goBack}
          />
          <Text style={styles.missingTitle}>文档</Text>
        </View>
        <Text style={styles.missingBody}>
          {loading ? '正在加载文档…' : '文档不存在或连接失败，请返回列表重试。'}
        </Text>
      </SafeAreaView>
    );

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
          isFavorite={favoriteIds.has(doc.id)}
          contentGetterRef={contentGetterRef}
          onBack={goBack}
          onToggleFavorite={() => toggleFavorite(doc.id)}
          onShare={() =>
            void Share.share({
              message: contentGetterRef.current(),
              title: title ?? doc.title,
            })
          }
          onChangeTitle={setTitle}
          onBlurTitle={saveTitle}
          onDelete={remove}
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
