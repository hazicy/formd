import { Platform, StyleSheet } from 'react-native';
import { colors, radius } from './ui';

export const workspaceStyles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  brand: { fontSize: 22, fontWeight: '700', color: colors.brand },
  action: { color: colors.brand, fontSize: 16 },
  subtitle: { padding: 24, color: colors.textMuted, fontSize: 16 },
  card: {
    padding: 20,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    marginBottom: 12,
    gap: 10,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: {
    flex: 1,
    fontSize: 17,
    color: colors.textCard,
    fontWeight: '600',
  },
  meta: { fontSize: 11, color: colors.textMeta },
  title: { fontSize: 27, fontWeight: '600', padding: 24, color: colors.text },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingBottom: 14,
    gap: 12,
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.brand,
  },
  delete: { color: colors.danger, fontSize: 12 },
  editor: { flex: 1, borderTopWidth: 1, borderColor: colors.border },
  input: {
    padding: 24,
    fontSize: 15,
    lineHeight: 26,
    color: colors.textBody,
    minHeight: 400,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  footer: {
    padding: 12,
    fontSize: 10,
    color: colors.textFooter,
    textAlign: 'center',
  },
});
