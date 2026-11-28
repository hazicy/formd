import type { MarkdownStyle } from '@expensify/react-native-live-markdown';
import { Platform } from 'react-native';
import { colors, radius } from '../../components/ui';

const monoFont = Platform.OS === 'ios' ? 'Menlo' : 'monospace';

export const markdownTheme: MarkdownStyle = {
  syntax: {
    color: colors.textFooter,
  },
  link: {
    color: colors.brand,
  },
  h1: {
    fontSize: 22,
  },
  blockquote: {
    borderColor: colors.brand,
    borderWidth: 3,
    marginLeft: 2,
    paddingLeft: 10,
  },
  code: {
    fontFamily: monoFont,
    fontSize: 14,
    color: colors.text,
    backgroundColor: colors.surface,
    borderRadius: 4,
    paddingHorizontal: 4,
  },
  pre: {
    fontFamily: monoFont,
    fontSize: 13.5,
    color: colors.text,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: 10,
  },
};
