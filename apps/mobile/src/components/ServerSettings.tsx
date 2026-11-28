import { useContext, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  BackendContext,
  defaultBackend,
  normalizeBackend,
} from '../lib/backend';

export function ServerSettings({ onClose }: { onClose: () => void }) {
  const { url, save } = useContext(BackendContext);
  const [draft, setDraft] = useState(url);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);

  function close() {
    if (!pending.current) onClose();
  }

  async function submit() {
    if (pending.current) return;

    let next: string;
    try {
      next =
        draft.trim() === defaultBackend
          ? defaultBackend
          : normalizeBackend(draft);
    } catch (error) {
      setError((error as Error).message);
      return;
    }

    pending.current = true;
    setSaving(true);
    setError('');
    try {
      await save(next);
      onClose();
    } catch {
      setError('无法保存服务器地址，请重试。');
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <View style={styles.backdrop}>
        <View style={styles.panel}>
          <Text style={styles.title}>服务器地址</Text>
          <TextInput
            accessibilityLabel="服务器地址"
            style={styles.input}
            value={draft}
            onChangeText={(value) => {
              setDraft(value);
              setError('');
            }}
            editable={!saving}
            keyboardType="url"
            autoCapitalize="none"
            autoCorrect={false}
            selectTextOnFocus
            returnKeyType="done"
            onSubmitEditing={() => void submit()}
          />
          {!!error && (
            <Text accessibilityLiveRegion="polite" style={styles.error}>
              {error}
            </Text>
          )}
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              disabled={saving}
              onPress={() => {
                setDraft(defaultBackend);
                setError('');
              }}
            >
              <Text style={styles.action}>填入默认地址</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={saving}
              onPress={close}
            >
              <Text style={styles.action}>取消</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={saving}
              onPress={() => void submit()}
            >
              <Text style={styles.action}>{saving ? '保存中…' : '保存'}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#0006',
  },
  panel: { backgroundColor: '#fafbf8', borderRadius: 16, padding: 20, gap: 12 },
  title: { color: '#30452e', fontSize: 20, fontWeight: '600' },
  input: {
    color: '#30452e',
    borderColor: '#7b876e',
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
  },
  error: { color: '#9a4030' },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 12,
  },
  action: { color: '#3e624b', fontSize: 15, paddingVertical: 10 },
});
