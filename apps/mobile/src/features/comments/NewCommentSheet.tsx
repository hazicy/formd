import { MAX_COMMENT_LENGTH } from '@formd/client';
import { Send, X } from 'lucide-react-native';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius } from '../../components/ui';
import { MentionSuggestionBar } from './CommentWidgets';
import type { CommentDraft } from './useDocumentComments';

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
  const insets = useSafeAreaInsets();
  const [body, setBody] = useState('');

  const visible = Boolean(draft);
  const canSend = body.trim().length > 0;

  function handleClose() {
    setBody('');
    onClose();
  }

  function handleSend() {
    if (!draft || !canSend) return;
    onSubmit(draft, body);
    setBody('');
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={styles.backdrop} onPress={handleClose} />
        <View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, 12) + 8 },
          ]}
        >
          <View style={styles.header}>
            <Text style={styles.title}>
              {draft?.anchor ? '添加划词评论' : '添加全文评论'}
            </Text>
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

          {draft?.anchor && draft.quote.length > 0 && (
            <View style={styles.quoteBox}>
              <View style={styles.quoteBar} />
              <Text style={styles.quoteText} numberOfLines={2}>
                {draft.quote}
              </Text>
            </View>
          )}

          <MentionSuggestionBar
            text={body}
            candidates={mentionCandidates}
            onSelect={setBody}
          />

          <View style={styles.composerRow}>
            <TextInput
              style={styles.input}
              value={body}
              onChangeText={setBody}
              placeholder="输入评论，输入 @ 提及协作者…"
              placeholderTextColor={colors.textFooter}
              multiline
              autoFocus
              maxLength={MAX_COMMENT_LENGTH}
              textAlignVertical="top"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="发布评论"
              disabled={!canSend}
              onPress={handleSend}
              style={({ pressed }) => [
                styles.sendBtn,
                !canSend && styles.sendBtnDisabled,
                pressed && canSend && styles.sendBtnPressed,
              ]}
            >
              <Send size={16} color="#FFFFFF" strokeWidth={2.2} />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.overlay,
  },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingHorizontal: 16,
    paddingTop: 14,
    gap: 12,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressedSurface: {
    backgroundColor: colors.surfaceStrong,
  },
  quoteBox: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
    backgroundColor: colors.warningBg,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  quoteBar: {
    width: 3,
    borderRadius: 2,
    backgroundColor: colors.star,
  },
  quoteText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textBody,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
  },
  input: {
    flex: 1,
    minHeight: 72,
    maxHeight: 160,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  sendBtnDisabled: {
    backgroundColor: colors.inputBorder,
  },
  sendBtnPressed: {
    opacity: 0.82,
  },
});
