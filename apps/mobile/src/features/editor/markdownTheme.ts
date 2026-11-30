import type { MarkdownStyle } from '@expensify/react-native-live-markdown';
import { Platform } from 'react-native';
import { colors, radius } from '../../components/ui';

const monoFont = Platform.OS === 'ios' ? 'Menlo' : 'monospace';

export const markdownTheme: MarkdownStyle = {
  syntax: {
    color: colors.textFooter,
  },
  link: {
    color: colors.accent,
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
  comment: {
    backgroundColor: '#FBF0D9',
    borderRadius: 4,
  },
  commentOverlap: {
    backgroundColor: '#F5DFB0',
    borderRadius: 4,
  },
  commentActive: {
    backgroundColor: '#F2C97D',
    borderRadius: 4,
  },
};
