import type { MarkdownTextInputStyle } from "react-native-enriched-markdown";
import { colors } from "../../components/ui";

export const COMMENT_HIGHLIGHT_COLORS = {
  normal: "#FCECC9",
  overlap: "#F6DDA4",
  active: "#F2C97D",
} as const;

export const enrichedMarkdownTheme: MarkdownTextInputStyle = {
  strong: {
    color: colors.text,
  },
  em: {
    color: colors.textBody,
  },
  link: {
    color: colors.accent,
    underline: true,
  },
  spoiler: {
    color: colors.textMuted,
    backgroundColor: colors.surfaceStrong,
  },
  h1: {
    fontSize: 24,
    fontWeight: "700",
    color: colors.text,
  },
  h2: {
    fontSize: 21,
    fontWeight: "700",
    color: colors.text,
  },
  h3: {
    fontSize: 18.5,
    fontWeight: "600",
    color: colors.text,
  },
  h4: {
    fontSize: 17,
    fontWeight: "600",
    color: colors.text,
  },
  h5: {
    fontSize: 16,
    fontWeight: "600",
    color: colors.textMuted,
  },
  h6: {
    fontSize: 15,
    fontWeight: "600",
    color: colors.textMuted,
  },
  list: {
    itemSpacing: 4,
  },
};
