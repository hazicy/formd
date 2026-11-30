import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  colors,
  radius,
} from '../../components/ui';

function LinkDialogBody({
  initialUrl,
  initialText,
  hasActiveLink,
  hasSelection,
  onClose,
  onSubmit,
  onRemove,
}: {
  initialUrl: string;
  initialText: string;
  hasActiveLink: boolean;
  hasSelection: boolean;
  onClose: () => void;
  onSubmit: (url: string, label?: string) => void;
  onRemove?: () => void;
}) {
  const [url, setUrl] = useState(initialUrl);
  const [label, setLabel] = useState(initialText);

  const trimmedUrl = url.trim();
  const showLabelInput = !hasActiveLink && !hasSelection;

  function handleConfirm() {
    if (!trimmedUrl) return;
    const normalized = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmedUrl)
      ? trimmedUrl
      : `https://${trimmedUrl}`;
    onSubmit(normalized, showLabelInput ? label.trim() || normalized : undefined);
    onClose();
  }

  return (
    <DialogContent>
      <DialogTitle>{hasActiveLink ? '编辑链接' : '插入链接'}</DialogTitle>
      <DialogDescription>
        {hasActiveLink
          ? '更新当前链接地址，或移除链接格式。'
          : hasSelection
            ? '为已选中的文字添加链接地址。'
            : '输入链接文字和目标地址。'}
      </DialogDescription>

      {showLabelInput && (
        <View style={styles.field}>
          <Text style={styles.label}>显示文字</Text>
          <TextInput
            style={styles.input}
            value={label}
            onChangeText={setLabel}
            placeholder="例如：Formd 文档"
            placeholderTextColor={colors.textFooter}
            autoCapitalize="none"
          />
        </View>
      )}

      <View style={styles.field}>
        <Text style={styles.label}>链接地址</Text>
        <TextInput
          style={styles.input}
          value={url}
          onChangeText={setUrl}
          placeholder="https://example.com"
          placeholderTextColor={colors.textFooter}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          autoFocus
          onSubmitEditing={handleConfirm}
        />
      </View>

      <View style={styles.actions}>
        {hasActiveLink && onRemove ? (
          <Button
            variant="danger"
            size="sm"
            label="移除链接"
            onPress={() => {
              onRemove();
              onClose();
            }}
          />
        ) : (
          <View />
        )}
        <View style={styles.rightActions}>
          <Button size="sm" label="取消" onPress={onClose} />
          <Button
            variant="primary"
            size="sm"
            label="确定"
            disabled={!trimmedUrl}
            onPress={handleConfirm}
          />
        </View>
      </View>
    </DialogContent>
  );
}

export function LinkDialog({
  visible,
  initialUrl,
  initialText,
  hasActiveLink,
  hasSelection,
  onClose,
  onSubmit,
  onRemove,
}: {
  visible: boolean;
  initialUrl: string;
  initialText: string;
  hasActiveLink: boolean;
  hasSelection: boolean;
  onClose: () => void;
  onSubmit: (url: string, label?: string) => void;
  onRemove?: () => void;
}) {
  return (
    <Dialog open={visible} onOpenChange={(open) => !open && onClose()}>
      {visible && (
        <LinkDialogBody
          initialUrl={initialUrl}
          initialText={initialText}
          hasActiveLink={hasActiveLink}
          hasSelection={hasSelection}
          onClose={onClose}
          onSubmit={onSubmit}
          onRemove={onRemove}
        />
      )}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: 6,
  },
  label: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.textMuted,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: radius.sm,
    backgroundColor: colors.canvas,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.text,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
