import { SmilePlus } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../../../components/ui';
import type { ReactionSummary } from '../types';

export function ReactionPills({
  editable,
  reactions,
  onToggle,
  onAdd,
}: {
  editable: boolean;
  reactions: readonly ReactionSummary[];
  onToggle: (emoji: string) => void;
  onAdd?: () => void;
}) {
  const active = reactions.filter((r) => r.count > 0);
  if (active.length === 0) return null;

  return (
    <View style={styles.bar}>
      {active.map((r) => (
        <Pressable
          key={r.label}
          disabled={!editable}
          onPress={() => onToggle(r.label)}
          style={({ pressed }) => [
            styles.pill,
            r.authorHasReacted && styles.pillActive,
            pressed && editable && styles.pressedFade,
          ]}
        >
          <Text style={styles.emoji}>{r.label}</Text>
          <Text
            style={[styles.count, r.authorHasReacted && styles.countActive]}
          >
            {r.count}
          </Text>
        </Pressable>
      ))}

      {editable && onAdd && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="添加表情回应"
          hitSlop={6}
          onPress={onAdd}
          style={({ pressed }) => [
            styles.addBtn,
            pressed && styles.pressedSurface,
          ]}
        >
          <SmilePlus size={13} color={colors.textFooter} strokeWidth={2} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pillActive: {
    backgroundColor: colors.warningBg,
    borderColor: '#E5C486',
  },
  emoji: {
    fontSize: 12.5,
  },
  count: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.textMuted,
  },
  countActive: {
    color: colors.warning,
  },
  addBtn: {
    width: 26,
    height: 24,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressedFade: {
    opacity: 0.72,
  },
  pressedSurface: {
    backgroundColor: colors.surfaceStrong,
  },
});
