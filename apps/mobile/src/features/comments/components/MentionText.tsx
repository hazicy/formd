import { StyleSheet, Text } from 'react-native';
import { colors } from '../../../components/ui';
import { tokenizeMentions } from '../mentions';

export function MentionText({
  text,
  numberOfLines,
}: {
  text: string;
  numberOfLines?: number;
}) {
  const tokens = tokenizeMentions(text);
  return (
    <Text style={styles.body} numberOfLines={numberOfLines}>
      {tokens.map((token, idx) =>
        token.isMention ? (
          <Text key={idx} style={styles.mention}>
            {token.text}
          </Text>
        ) : (
          token.text
        ),
      )}
    </Text>
  );
}

const styles = StyleSheet.create({
  body: {
    fontSize: 14.5,
    lineHeight: 21,
    color: colors.textBody,
  },
  mention: {
    color: colors.warning,
    fontWeight: '600',
  },
});
