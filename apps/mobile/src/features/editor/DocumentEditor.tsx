import type { FormdApi } from '@formd/client';
import { Trash2 } from 'lucide-react-native';
import { useEffect, type MutableRefObject } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { Button, colors } from '../../components/ui';
import { workspaceStyles as s } from '../../components/workspaceStyles';
import { EditorToolbar } from './EditorToolbar';
import { LiveMarkdownEditor } from './LiveMarkdownEditor';
import { useYjsTextBridge } from './useYjsTextBridge';

function statusLabel(status: string) {
  switch (status) {
    case 'connected':
      return '实时同步已连接';
    case 'deleted':
      return '文档已删除';
    case 'offline':
      return '离线 · 保持页面打开等待重连';
    case 'error':
      return '同步失败，请导出备份';
    default:
      return '正在连接…';
  }
}

export function DocumentEditor({
  client,
  documentId,
  title,
  contentGetterRef,
  onChangeTitle,
  onBlurTitle,
  onDelete,
}: {
  client: FormdApi;
  documentId: string;
  title: string;
  contentGetterRef: MutableRefObject<() => string>;
  onChangeTitle: (value: string) => void;
  onBlurTitle: () => void;
  onDelete: () => void;
}) {
  const {
    value,
    status,
    forcedSelection,
    getContent,
    handleChangeText,
    handleSelectionChange,
    applyEdit,
  } = useYjsTextBridge(client, documentId);

  useEffect(() => {
    contentGetterRef.current = getContent;
    return () => {
      contentGetterRef.current = () => '';
    };
  }, [contentGetterRef, getContent]);

  const editable = status === 'connected' || status === 'offline';

  return (
    <>
      <TextInput
        style={s.title}
        accessibilityLabel="文档标题"
        value={title}
        maxLength={160}
        onChangeText={onChangeTitle}
        onBlur={onBlurTitle}
      />
      <View style={s.row}>
        <View style={s.statusRow}>
          {status === 'connected' && <View style={s.statusDot} />}
          <Text style={s.meta}>{statusLabel(status)}</Text>
        </View>
        <View style={s.rowActions}>
          <Button
            size="sm"
            variant="danger"
            label="删除"
            icon={<Trash2 size={14} color={colors.danger} strokeWidth={2} />}
            onPress={onDelete}
          />
        </View>
      </View>
      <ScrollView style={s.editor} keyboardShouldPersistTaps="handled">
        <LiveMarkdownEditor
          value={value}
          editable={editable}
          selection={forcedSelection}
          onChangeText={handleChangeText}
          onSelectionChange={handleSelectionChange}
        />
      </ScrollView>
      <EditorToolbar disabled={!editable} onCommand={applyEdit} />
      <Text style={s.footer}>
        MARKDOWN · {value.length} 字符 · 离线修改仅保存在内存
      </Text>
    </>
  );
}
