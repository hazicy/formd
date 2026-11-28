import Markdown from 'react-native-markdown-display';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { workspaceStyles as s } from './workspaceStyles';

function statusLabel(status: string) {
  switch (status) {
    case 'connected':
      return '● 实时同步已连接';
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
        <Text style={s.meta}>{statusLabel(status)}</Text>
        <Pressable onPress={onTogglePreview}>
          <Text style={s.action}>{preview ? '编辑' : '预览'}</Text>
        </Pressable>
        <Pressable onPress={onDelete}>
          <Text style={s.delete}>删除</Text>
        </Pressable>
      </View>
      <ScrollView style={s.editor} keyboardShouldPersistTaps="handled">
        <View style={{ padding: preview ? 24 : 0 }}>
          {preview ? (
            <Markdown
              style={{
                body: { color: '#4d6045', fontSize: 15, lineHeight: 26 },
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
