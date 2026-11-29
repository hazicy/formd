import { useContext, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import {
  BackendContext,
  defaultBackend,
  normalizeBackend,
} from '../lib/backend';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  colors,
  radius,
} from './ui';

export function ServerSettings({
  open = true,
  onClose,
}: {
  open?: boolean;
  onClose: () => void;
}) {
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
    } catch (err) {
      setError((err as Error).message);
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
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) close();
      }}
    >
      <DialogContent closeOnOverlayPress={!saving}>
        <DialogTitle>服务器地址</DialogTitle>
        <DialogDescription>
          填写 Formd 后端的完整地址（含 http:// 或 https://）。
        </DialogDescription>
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
          <Button
            label="默认地址"
            disabled={saving}
            onPress={() => {
              setDraft(defaultBackend);
              setError('');
            }}
          />
          <Button label="取消" disabled={saving} onPress={close} />
          <Button
            variant="primary"
            label={saving ? '保存中…' : '保存'}
            disabled={saving}
            onPress={() => void submit()}
          />
        </View>
      </DialogContent>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  input: {
    color: colors.text,
    backgroundColor: colors.surface,
    borderColor: colors.inputBorder,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
  },
  error: { color: colors.error, fontSize: 13 },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
  },
});
