import type { FormdApi } from '@formd/client';
import { ChevronLeft, Share2, Star, Trash2 } from 'lucide-react-native';
import { useEffect, type MutableRefObject } from 'react';
import {
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Button, colors } from '../../components/ui';
import { EditorToolbar } from './EditorToolbar';
import { LiveMarkdownEditor } from './LiveMarkdownEditor';
import { PresencePill } from './PresenceBar';
import { useYjsTextBridge } from './useYjsTextBridge';

export function DocumentEditor({
  client,
  documentId,
  title,
  isFavorite = false,
  contentGetterRef,
  onBack,
  onToggleFavorite,
  onShare,
  onChangeTitle,
  onBlurTitle,
  onDelete,
}: {
  client: FormdApi;
  documentId: string;
  title: string;
  isFavorite?: boolean;
  contentGetterRef: MutableRefObject<() => string>;
  onBack: () => void;
  onToggleFavorite?: () => void;
  onShare: () => void;
  onChangeTitle: (value: string) => void;
  onBlurTitle: () => void;
  onDelete: () => void;
}) {
  const {
    value,
    status,
    persistenceStatus,
    members,
    connectionId,
    forcedSelection,
    getContent,
    handleChangeText,
    handleSelectionChange,
    applyEdit,
    jumpToMember,
  } = useYjsTextBridge(client, documentId);

  useEffect(() => {
    contentGetterRef.current = getContent;
    return () => {
      contentGetterRef.current = () => '';
    };
  }, [contentGetterRef, getContent]);

  const editable = status === 'connected' || status === 'offline';

  return (
    <View style={styles.sheet}>
      <View style={styles.topBar}>
        <Button
          size="icon"
          variant="subtle"
          accessibilityLabel="返回文档列表"
          icon={<ChevronLeft size={20} color={colors.brand} strokeWidth={2.2} />}
          onPress={onBack}
        />
        <View style={styles.topActions}>
          <PresencePill
            status={status}
            persistenceStatus={persistenceStatus}
            members={members}
            connectionId={connectionId}
            onJumpToMember={jumpToMember}
          />
          {onToggleFavorite && (
            <Button
              size="icon"
              accessibilityLabel={isFavorite ? '取消收藏' : '收藏文档'}
              icon={
                <Star
                  size={18}
                  color={isFavorite ? colors.star : colors.brandMuted}
                  fill={isFavorite ? colors.star : 'transparent'}
                  strokeWidth={2}
                />
              }
              onPress={onToggleFavorite}
            />
          )}
          <Button
            size="icon"
            accessibilityLabel="导出内容"
            icon={<Share2 size={18} color={colors.brandMuted} strokeWidth={2} />}
            onPress={onShare}
          />
          <Button
            size="icon"
            accessibilityLabel="删除文档"
            icon={<Trash2 size={18} color={colors.danger} strokeWidth={2} />}
            onPress={onDelete}
          />
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <TextInput
          style={styles.title}
          accessibilityLabel="文档标题"
          value={title}
          placeholder="无标题文档"
          placeholderTextColor={colors.textFooter}
          maxLength={160}
          onChangeText={onChangeTitle}
          onBlur={onBlurTitle}
        />
        <View style={styles.divider} />
        <LiveMarkdownEditor
          value={value}
          editable={editable}
          selection={forcedSelection}
          onChangeText={handleChangeText}
          onSelectionChange={handleSelectionChange}
        />
      </ScrollView>

      <EditorToolbar
        disabled={!editable}
        charCount={value.length}
        onCommand={applyEdit}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bg,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  scroll: {
    flex: 1,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.text,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 14,
    letterSpacing: -0.5,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.borderSubtle,
    marginHorizontal: 22,
    marginBottom: 4,
  },
});
