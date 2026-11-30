import { X } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BottomSheet, colors, radius } from '../../components/ui';
import { CommentComposer } from './components/CommentComposer';
import { QuoteBanner } from './components/QuoteBanner';
import type { CommentDraft } from './types';

export function NewCommentSheet({
  draft,
  mentionCandidates,
  onClose,
  onSubmit,
}: {
  draft: CommentDraft | null;
  mentionCandidates: readonly string[];
  onClose: () => void;
  onSubmit: (draft: CommentDraft, body: string) => void;
}) {
  const [body, setBody] = useState('');

  const handleClose = useCallback(() => {
    setBody('');
    onClose();
  }, [onClose]);

  function handleSend() {
    const trimmed = body.trim();
    if (!draft || !trimmed) return;
    onSubmit(draft, trimmed);
    setBody('');
  }

  const header = (
    <View style={styles.header}>
      <Text style={styles.title}>{draft?.anchor ? '划词评论' : '全文评论'}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="关闭"
        hitSlop={10}
        onPress={handleClose}
        style={({ pressed }) => [
          styles.closeBtn,
          pressed && styles.pressedSurface,
        ]}
      >
        <X size={18} color={colors.textMuted} strokeWidth={2} />
      </Pressable>
    </View>
  );

  return (
    <BottomSheet
      visible={Boolean(draft)}
      onClose={handleClose}
      header={header}
      dragThreshold={44}
      sheetStyle={styles.sheet}
    >
      {draft?.anchor && draft.quote.length > 0 && (
        <View style={styles.quoteContainer}>
          <QuoteBanner excerpt={{ text: draft.quote, state: 'live' }} />
        </View>
      )}

      <CommentComposer
        value={body}
        onChangeText={setBody}
        onSubmit={handleSend}
        mentionCandidates={mentionCandidates}
        placeholder="写下你的想法，输入 @ 提及协作者…"
        autoFocus
      />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheet: {
    backgroundColor: colors.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  title: {
    fontSize: 15.5,
    fontWeight: '700',
    color: colors.text,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressedSurface: {
    backgroundColor: colors.surfaceStrong,
  },
  quoteContainer: {
    paddingHorizontal: 14,
    paddingBottom: 10,
  },
});
