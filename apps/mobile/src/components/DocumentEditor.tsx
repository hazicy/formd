import { Eye, Pencil, Trash2 } from 'lucide-react-native';
import Markdown from 'react-native-markdown-display';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { Button, colors } from './ui';
import { workspaceStyles as s } from './workspaceStyles';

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
  title,
  content,
  status,
  preview,
  onChangeTitle,
  onBlurTitle,
  onTogglePreview,
  onDelete,
  onChangeContent,
}: {
  title: string;
  content: string;
  status: string;
  preview: boolean;
  onChangeTitle: (value: string) => void;
  onBlurTitle: () => void;
  onTogglePreview: () => void;
  onDelete: () => void;
  onChangeContent: (value: string) => void;
}) {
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
            label={preview ? '编辑' : '预览'}
            icon={
              preview ? (
                <Pencil size={14} color={colors.brand} strokeWidth={2} />
              ) : (
                <Eye size={14} color={colors.brand} strokeWidth={2} />
              )
            }
            onPress={onTogglePreview}
          />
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
        <View style={{ padding: preview ? 24 : 0 }}>
          {preview ? (
            <Markdown
              style={{
                body: { color: colors.textBody, fontSize: 15, lineHeight: 26 },
              }}
            >
              {content}
            </Markdown>
          ) : (
            <TextInput
              multiline
              textAlignVertical="top"
              style={s.input}
              accessibilityLabel="Markdown 编辑器"
              value={content}
              editable={status === 'connected' || status === 'offline'}
              onChangeText={onChangeContent}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="开始写作…"
            />
          )}
        </View>
      </ScrollView>
      <Text style={s.footer}>
        MARKDOWN · {content.length} 字符 · 离线修改仅保存在内存
      </Text>
    </>
  );
}
