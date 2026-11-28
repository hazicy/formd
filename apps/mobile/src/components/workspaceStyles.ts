import { Platform, StyleSheet } from 'react-native';

export const workspaceStyles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#fafbf8' },
  header: {
    padding: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderColor: '#e1e7dc',
  },
  brand: { fontSize: 24, fontWeight: '700', color: '#3e624b' },
  action: { color: '#3e624b', fontSize: 16 },
  subtitle: { padding: 24, color: '#7b876e', fontSize: 16 },
  card: {
    padding: 20,
    backgroundColor: '#edf2e7',
    borderRadius: 12,
    marginBottom: 12,
    gap: 10,
  },
  cardTitle: { fontSize: 17, color: '#344b33', fontWeight: '600' },
  meta: { fontSize: 11, color: '#7c8b72' },
  title: { fontSize: 27, fontWeight: '600', padding: 24, color: '#30452e' },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingBottom: 16,
  },
  delete: { color: '#a06a58', fontSize: 12 },
  editor: { flex: 1, borderTopWidth: 1, borderColor: '#e1e7dc' },
  input: {
    padding: 24,
    fontSize: 15,
    lineHeight: 26,
    color: '#4d6045',
    minHeight: 400,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  footer: { padding: 12, fontSize: 10, color: '#8b957f', textAlign: 'center' },
});
