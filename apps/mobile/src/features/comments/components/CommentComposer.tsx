import { MAX_COMMENT_LENGTH } from '@formd/client';
import { AtSign, Send } from 'lucide-react-native';
import { useRef, type ComponentRef } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Avatar, colors, radius } from '../../../components/ui';
import {
  applyMentionSelection,
  extractMentionQuery,
  filterMentionCandidates,
  insertMentionTrigger,
} from '../mentions';

export function CommentComposer({
  value,
  onChangeText,
  onSubmit,
  mentionCandidates,
  placeholder = '写回复…',
  autoFocus = false,
  compact = false,
}: {
  value: string;
  onChangeText: (next: string) => void;
  onSubmit: () => void;
  mentionCandidates: readonly string[];
  placeholder?: string;
  autoFocus?: boolean;
  compact?: boolean;
}) {
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const canSend = value.trim().length > 0;
  const nearLimit = value.length >= Math.floor(MAX_COMMENT_LENGTH * 0.85);

  const mentionQuery = extractMentionQuery(value);
  const suggestions =
    mentionQuery !== null && mentionCandidates.length > 0
      ? filterMentionCandidates(mentionCandidates, mentionQuery)
      : [];

  function handleInsertMention() {
    onChangeText(insertMentionTrigger(value));
    inputRef.current?.focus();
  }

  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      {suggestions.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="always"
          contentContainerStyle={styles.mentionRow}
        >
          {suggestions.map((name) => (
            <Pressable
              key={name}
              onPress={() => onChangeText(applyMentionSelection(value, name))}
              style={({ pressed }) => [
                styles.mentionChip,
                pressed && styles.pressedSurface,
              ]}
            >
              <Avatar name={name} size={18} />
              <Text style={styles.mentionChipText}>{name}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      <View style={styles.row}>
        <View style={styles.inputBox}>
          <TextInput
            ref={inputRef}
            style={[styles.input, compact && styles.inputCompact]}
            value={value}
            onChangeText={onChangeText}
            placeholder={placeholder}
            placeholderTextColor={colors.textFooter}
            multiline
            autoFocus={autoFocus}
            maxLength={MAX_COMMENT_LENGTH}
            textAlignVertical="center"
          />
          {mentionCandidates.length > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="提及协作者"
              hitSlop={6}
              onPress={handleInsertMention}
              style={({ pressed }) => [
                styles.atBtn,
                pressed && styles.pressedSurface,
              ]}
            >
              <AtSign size={15} color={colors.textMuted} strokeWidth={2} />
            </Pressable>
          )}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="发送评论"
          disabled={!canSend}
          onPress={onSubmit}
          style={({ pressed }) => [
            styles.sendBtn,
            compact && styles.sendBtnCompact,
            !canSend && styles.sendBtnDisabled,
            pressed && canSend && styles.pressedFade,
          ]}
        >
          <Send
            size={compact ? 14 : 15}
            color="#FFFFFF"
            strokeWidth={2.2}
          />
        </Pressable>
      </View>

      {nearLimit && (
        <Text style={styles.limitText}>
          {value.length} / {MAX_COMMENT_LENGTH}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 10,
    backgroundColor: colors.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  wrapCompact: {
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 8,
    backgroundColor: colors.canvas,
  },
  mentionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingBottom: 6,
  },
  mentionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingLeft: 4,
    paddingRight: 10,
    paddingVertical: 4,
  },
  mentionChipText: {
    fontSize: 12.5,
    fontWeight: '500',
    color: colors.text,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  inputBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: 20,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 4,
  },
  input: {
    flex: 1,
    minHeight: 32,
    maxHeight: 112,
    fontSize: 14.5,
    lineHeight: 20,
    color: colors.text,
    paddingVertical: 4,
  },
  inputCompact: {
    minHeight: 28,
    maxHeight: 84,
    fontSize: 14,
  },
  atBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 1,
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 1,
  },
  sendBtnCompact: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  sendBtnDisabled: {
    backgroundColor: colors.inputBorder,
  },
  limitText: {
    marginTop: 4,
    fontSize: 11,
    color: colors.warning,
    textAlign: 'right',
  },
  pressedSurface: {
    backgroundColor: colors.surfaceStrong,
  },
  pressedFade: {
    opacity: 0.72,
  },
});
