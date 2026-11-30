import { COMMENT_REACTIONS } from '@formd/client';
import { PRESENCE_COLORS } from '@formd/shared';
import { SmilePlus } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../../components/ui';

export function colorForAuthor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return PRESENCE_COLORS[hash % PRESENCE_COLORS.length];
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return '刚刚';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} 小时前`;
  return new Date(timestamp).toLocaleDateString('zh-CN', {
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Extracts an active `@query` token at the end of `text` if the user is
 * currently typing a mention (e.g. "hello @Al" -> "Al", "@" -> "").
 * Returns `null` when not typing a mention.
 */
export function extractMentionQuery(text: string): string | null {
  const match = /(?:^|\s)@([^\s@]*)$/.exec(text);
  return match ? match[1] : null;
}

export function applyMentionSelection(text: string, name: string): string {
  return text.replace(/(^|\s)@([^\s@]*)$/, `$1@${name} `);
}

export function MentionText({ text }: { text: string }) {
  const parts = text.split(/(@[\p{L}\p{N}_-]+(?:\s[\p{L}\p{N}_-]+)?)/u);
  return (
    <Text style={styles.messageBody}>
      {parts.map((part, idx) =>
        part.startsWith('@') ? (
          <Text key={idx} style={styles.mentionHighlight}>
            {part}
          </Text>
        ) : (
          part
        ),
      )}
    </Text>
  );
}

export function MentionSuggestionBar({
  text,
  candidates,
  onSelect,
}: {
  text: string;
  candidates: readonly string[];
  onSelect: (nextText: string) => void;
}) {
  const query = extractMentionQuery(text);
  if (query === null || candidates.length === 0) return null;

  const lowered = query.toLowerCase();
  const filtered = lowered
    ? candidates.filter((name) => name.toLowerCase().includes(lowered))
    : candidates;
  if (filtered.length === 0) return null;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="always"
      contentContainerStyle={styles.mentionRow}
    >
      {filtered.map((name) => (
        <Pressable
          key={name}
          onPress={() => onSelect(applyMentionSelection(text, name))}
          style={({ pressed }) => [
            styles.mentionChip,
            pressed && styles.pressedSurface,
          ]}
        >
          <Text style={styles.mentionChipText}>@{name}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

export function ReactionRow({
  editable,
  reactions,
  onToggle,
}: {
  editable: boolean;
  reactions: { label: string; count: number; authorHasReacted: boolean }[];
  onToggle: (emoji: string) => void;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const activeReactions = reactions.filter((r) => r.count > 0);

  if (!editable && activeReactions.length === 0) return null;

  return (
    <View style={styles.reactionWrap}>
      <View style={styles.reactionBar}>
        {activeReactions.map((r) => (
          <Pressable
            key={r.label}
            disabled={!editable}
            onPress={() => onToggle(r.label)}
            style={[
              styles.reactionPill,
              r.authorHasReacted && styles.reactionPillActive,
            ]}
          >
            <Text style={styles.reactionEmoji}>{r.label}</Text>
            <Text
              style={[
                styles.reactionCount,
                r.authorHasReacted && styles.reactionCountActive,
              ]}
            >
              {r.count}
            </Text>
          </Pressable>
        ))}

        {editable && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="添加表情回应"
            hitSlop={6}
            onPress={() => setPickerOpen((prev) => !prev)}
            style={({ pressed }) => [
              styles.addReactionBtn,
              pickerOpen && styles.addReactionBtnActive,
              pressed && styles.pressedSurface,
            ]}
          >
            <SmilePlus
              size={13}
              color={pickerOpen ? colors.brand : colors.textFooter}
              strokeWidth={2}
            />
          </Pressable>
        )}
      </View>

      {editable && pickerOpen && (
        <View style={styles.emojiTray}>
          {COMMENT_REACTIONS.map((emoji) => {
            const reacted = reactions.some(
              (r) => r.label === emoji && r.authorHasReacted,
            );
            return (
              <Pressable
                key={emoji}
                onPress={() => {
                  onToggle(emoji);
                  setPickerOpen(false);
                }}
                style={({ pressed }) => [
                  styles.trayItem,
                  reacted && styles.trayItemActive,
                  pressed && styles.pressedSurface,
                ]}
              >
                <Text style={styles.trayEmoji}>{emoji}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  messageBody: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textBody,
  },
  mentionHighlight: {
    color: colors.warning,
    fontWeight: '600',
  },
  mentionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 2,
  },
  mentionChip: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  mentionChipText: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.brand,
  },
  pressedSurface: {
    backgroundColor: colors.surfaceStrong,
  },
  reactionWrap: {
    gap: 6,
    marginTop: 2,
  },
  reactionBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  reactionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  reactionPillActive: {
    backgroundColor: colors.warningBg,
    borderColor: colors.star,
  },
  reactionEmoji: {
    fontSize: 12,
  },
  reactionCount: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  reactionCountActive: {
    color: colors.warning,
  },
  addReactionBtn: {
    width: 24,
    height: 22,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addReactionBtnActive: {
    backgroundColor: colors.surface,
  },
  emojiTray: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 2,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 4,
  },
  trayItem: {
    width: 30,
    height: 28,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trayItemActive: {
    backgroundColor: colors.warningBg,
  },
  trayEmoji: {
    fontSize: 15,
  },
});
