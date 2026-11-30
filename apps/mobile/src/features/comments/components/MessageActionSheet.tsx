import { COMMENT_REACTIONS } from '@formd/client';
import { Pencil, Trash2 } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar, BottomSheet, colors, radius } from '../../../components/ui';
import type { ReactionSummary } from '../types';

export function MessageActionSheet({
  visible,
  editable,
  isOwn,
  authorName,
  preview,
  reactions,
  onClose,
  onToggleReaction,
  onEdit,
  onDelete,
}: {
  visible: boolean;
  editable: boolean;
  isOwn: boolean;
  authorName: string;
  preview: string;
  reactions: readonly ReactionSummary[];
  onClose: () => void;
  onToggleReaction: (emoji: string) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  if (!visible) return null;

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      animationType="fade"
      avoidKeyboard={false}
      dragThreshold={40}
      sheetStyle={styles.sheet}
    >
      <View style={styles.body}>
        <View style={styles.preview}>
          <Avatar name={authorName} size={22} />
          <Text style={styles.previewText} numberOfLines={2}>
            <Text style={styles.previewAuthor}>{authorName}：</Text>
            {preview}
          </Text>
        </View>

        {editable && (
          <View style={styles.emojiBar}>
            {COMMENT_REACTIONS.map((emoji) => {
              const reacted = reactions.some(
                (r) => r.label === emoji && r.authorHasReacted,
              );
              return (
                <Pressable
                  key={emoji}
                  accessibilityRole="button"
                  accessibilityLabel={`回应 ${emoji}`}
                  onPress={() => {
                    onToggleReaction(emoji);
                    onClose();
                  }}
                  style={({ pressed }) => [
                    styles.emojiCell,
                    reacted && styles.emojiCellActive,
                    pressed && styles.pressedSurface,
                  ]}
                >
                  <Text style={styles.emojiText}>{emoji}</Text>
                </Pressable>
              );
            })}
          </View>
        )}

        {editable && isOwn && (
          <View style={styles.actionList}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onClose();
                onEdit();
              }}
              style={({ pressed }) => [
                styles.actionItem,
                pressed && styles.pressedSurface,
              ]}
            >
              <Pencil size={17} color={colors.text} strokeWidth={2} />
              <Text style={styles.actionText}>编辑评论</Text>
            </Pressable>
            <View style={styles.divider} />
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onClose();
                onDelete();
              }}
              style={({ pressed }) => [
                styles.actionItem,
                pressed && styles.pressedDanger,
              ]}
            >
              <Trash2 size={17} color={colors.danger} strokeWidth={2} />
              <Text style={styles.actionDanger}>删除评论</Text>
            </Pressable>
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          onPress={onClose}
          style={({ pressed }) => [
            styles.cancelBtn,
            pressed && styles.pressedSurface,
          ]}
        >
          <Text style={styles.cancelText}>取消</Text>
        </Pressable>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheet: {
    paddingHorizontal: 16,
  },
  body: {
    gap: 12,
    paddingTop: 6,
    paddingBottom: 6,
  },
  preview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  previewText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
  },
  previewAuthor: {
    fontWeight: '600',
    color: colors.text,
  },
  emojiBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  emojiCell: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiCellActive: {
    backgroundColor: colors.warningBg,
    borderWidth: 1,
    borderColor: '#E5C486',
  },
  emojiText: {
    fontSize: 22,
  },
  actionList: {
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  actionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  actionText: {
    fontSize: 15,
    fontWeight: '500',
    color: colors.text,
  },
  actionDanger: {
    fontSize: 15,
    fontWeight: '500',
    color: colors.danger,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.borderSubtle,
    marginLeft: 44,
  },
  cancelBtn: {
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 13,
    alignItems: 'center',
  },
  cancelText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.textMuted,
  },
  pressedSurface: {
    backgroundColor: colors.surfaceStrong,
  },
  pressedDanger: {
    backgroundColor: colors.dangerBg,
  },
});
