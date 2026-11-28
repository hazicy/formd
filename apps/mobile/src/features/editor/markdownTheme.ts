import type { MarkdownStyle } from '@expensify/react-native-live-markdown';
import { Platform } from 'react-native';
import { colors, radius } from '../../components/ui';

const monoFont = Platform.OS === 'ios' ? 'Menlo' : 'monospace';

export const markdownTheme: MarkdownStyle = {
  syntax: {
    color: colors.textFooter,
  },
  link: {
    color: colors.brandMuted,
  },
  h1: {
    fontSize: 22,
  },
  blockquote: {
    borderColor: colors.inputBorder,
    borderWidth: 3,
    marginLeft: 2,
    paddingLeft: 12,
  },
  code: {
    fontFamily: monoFont,
    fontSize: 14,
    color: colors.text,
    backgroundColor: colors.surface,
    borderRadius: 5,
    paddingHorizontal: 5,
  },
  pre: {
    fontFamily: monoFont,
    fontSize: 13.5,
    color: colors.text,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: 12,
  },
};
