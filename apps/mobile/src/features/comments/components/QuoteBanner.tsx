import type { CommentExcerpt } from '@formd/client';
import { LocateFixed } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../../../components/ui';

export function QuoteBanner({
  excerpt,
  compact = false,
  onPress,
}: {
  excerpt: CommentExcerpt;
  compact?: boolean;
  onPress?: () => void;
}) {
  const interactive = excerpt.state === 'live' && Boolean(onPress);

  const content = (
    <>
      <View
        style={[
          styles.bar,
          excerpt.state === 'document' && styles.barDocument,
          excerpt.state === 'deleted' && styles.barDeleted,
        ]}
      />
      <Text
        style={[
          styles.text,
          compact && styles.textCompact,
          excerpt.state === 'deleted' && styles.textDeleted,
          excerpt.state === 'document' && styles.textDocument,
        ]}
        numberOfLines={compact ? 1 : 2}
      >
        {excerpt.text}
      </Text>
      {interactive && (
        <View style={styles.locateBadge}>
          <LocateFixed size={12} color={colors.warning} strokeWidth={2.1} />
          {!compact && <Text style={styles.locateText}>定位</Text>}
        </View>
      )}
    </>
  );

  if (interactive) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`定位原文：${excerpt.text}`}
        onPress={onPress}
        style={({ pressed }) => [
          styles.wrap,
          compact && styles.wrapCompact,
          pressed && styles.pressed,
        ]}
      >
        {content}
      </Pressable>
    );
  }

  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>{content}</View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.canvas,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  wrapCompact: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: radius.xs,
    borderWidth: 0,
    backgroundColor: colors.surface,
  },
  pressed: {
    backgroundColor: colors.surfaceStrong,
  },
  bar: {
    width: 3,
    alignSelf: 'stretch',
    minHeight: 14,
    borderRadius: 2,
    backgroundColor: colors.star,
  },
  barDocument: {
    backgroundColor: colors.brandMuted,
  },
  barDeleted: {
    backgroundColor: colors.textFooter,
  },
  text: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.textMuted,
  },
  textCompact: {
    fontSize: 12,
    lineHeight: 16,
  },
  textDeleted: {
    textDecorationLine: 'line-through',
    color: colors.textFooter,
  },
  textDocument: {
    fontWeight: '600',
    color: colors.brand,
  },
  locateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.warningBg,
  },
  locateText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.warning,
  },
});
