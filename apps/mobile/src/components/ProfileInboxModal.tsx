import type { CommentInboxItem } from '@formd/client';
import { PRESENCE_COLORS, type PresenceUser } from '@formd/shared';
import {
  Check,
  MessageSquare,
  RefreshCw,
  Server,
  X,
} from 'lucide-react-native';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getAvatarInitial } from '../lib/profile';
import { colors, radius } from './ui';

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return '刚刚';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} 小时前`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay} 天前`;
  return new Date(timestamp).toLocaleDateString('zh-CN', {
    month: 'short',
    day: 'numeric',
  });
}

export function ProfileInboxModal({
  visible,
  profile,
  apiHost,
  inboxItems,
  inboxLoading,
  onClose,
  onUpdateProfile,
  onRefreshInbox,
  onOpenInboxItem,
  onOpenSettings,
}: {
  visible: boolean;
  profile: PresenceUser;
  apiHost: string;
  inboxItems: readonly CommentInboxItem[];
  inboxLoading: boolean;
  onClose: () => void;
  onUpdateProfile: (next: PresenceUser) => void;
  onRefreshInbox: () => void;
  onOpenInboxItem: (item: CommentInboxItem) => void;
  onOpenSettings: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const displayName = nameDraft ?? profile.name;

  function commitName() {
    if (nameDraft === null) return;
    const trimmed = nameDraft.trim().slice(0, 48);
    if (trimmed && trimmed !== profile.name) {
      onUpdateProfile({ ...profile, name: trimmed });
    }
    setNameDraft(null);
  }

  function handleClose() {
    setNameDraft(null);
    onClose();
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={styles.backdrop} onPress={handleClose} />
        <View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, 16) + 8 },
          ]}
        >
          <View style={styles.handleWrap}>
            <View style={styles.handle} />
          </View>

          <View style={styles.header}>
            <Text style={styles.headerTitle}>个人资料与讨论</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="关闭"
              hitSlop={10}
              onPress={handleClose}
              style={({ pressed }) => [
                styles.closeBtn,
                pressed && styles.pressedSurface,
              ]}
            >
              <X size={18} color={colors.textMuted} strokeWidth={2} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Identity Card */}
            <View style={styles.profileCard}>
              <View style={styles.profileTop}>
                <View
                  style={[
                    styles.largeAvatar,
                    { backgroundColor: profile.color },
                  ]}
                >
                  <Text style={styles.largeAvatarText}>
                    {getAvatarInitial(displayName || profile.name)}
                  </Text>
                </View>
                <View style={styles.nameColumn}>
                  <Text style={styles.fieldLabel}>协作显示名称</Text>
                  <TextInput
                    style={styles.nameInput}
                    accessibilityLabel="协作显示名称"
                    value={displayName}
                    onChangeText={setNameDraft}
                    onBlur={commitName}
                    onSubmitEditing={commitName}
                    maxLength={48}
                    returnKeyType="done"
                    placeholder="输入你的名字"
                    placeholderTextColor={colors.textFooter}
                  />
                </View>
              </View>

              <View style={styles.colorRow}>
                <Text style={styles.colorLabel}>头像与光标色</Text>
                <View style={styles.swatches}>
                  {PRESENCE_COLORS.map((swatch) => {
                    const selected = profile.color === swatch;
                    return (
                      <Pressable
                        key={swatch}
                        accessibilityRole="button"
                        accessibilityLabel={`选择颜色 ${swatch}`}
                        accessibilityState={{ selected }}
                        onPress={() =>
                          onUpdateProfile({ ...profile, color: swatch })
                        }
                        style={[
                          styles.swatch,
                          { backgroundColor: swatch },
                          selected && styles.swatchSelected,
                        ]}
                      >
                        {selected && (
                          <Check size={13} color="#FFFFFF" strokeWidth={2.6} />
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>

            {/* Comment Inbox Section */}
            <View style={styles.inboxSection}>
              <View style={styles.inboxHeader}>
                <View style={styles.inboxTitleRow}>
                  <MessageSquare
                    size={15}
                    color={colors.brand}
                    strokeWidth={2}
                  />
                  <Text style={styles.inboxTitle}>待我处理的讨论</Text>
                  {inboxItems.length > 0 && (
                    <View style={styles.countBadge}>
                      <Text style={styles.countBadgeText}>
                        {inboxItems.length}
                      </Text>
                    </View>
                  )}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="刷新讨论"
                  hitSlop={8}
                  disabled={inboxLoading}
                  onPress={onRefreshInbox}
                  style={({ pressed }) => [
                    styles.refreshBtn,
                    pressed && styles.pressedSurface,
                  ]}
                >
                  <RefreshCw
                    size={14}
                    color={colors.textMuted}
                    strokeWidth={2}
                  />
                </Pressable>
              </View>

              {inboxItems.length === 0 ? (
                <View style={styles.emptyInbox}>
                  <Text style={styles.emptyInboxText}>
                    {inboxLoading
                      ? '正在加载讨论…'
                      : '暂无待处理的讨论。有人 @你 或回复你发起的评论时，会出现在这里。'}
                  </Text>
                </View>
              ) : (
                <View style={styles.inboxList}>
                  {inboxItems.map((item) => (
                    <Pressable
                      key={`${item.documentId}:${item.threadId}`}
                      onPress={() => {
                        onClose();
                        onOpenInboxItem(item);
                      }}
                      style={({ pressed }) => [
                        styles.inboxItem,
                        pressed && styles.inboxItemPressed,
                      ]}
                    >
                      <View style={styles.inboxItemTop}>
                        <Text style={styles.inboxDocTitle} numberOfLines={1}>
                          {item.documentTitle || '无标题文档'}
                        </Text>
                        <Text style={styles.inboxTime}>
                          {formatRelativeTime(item.message.createdAt)}
                        </Text>
                      </View>
                      <View style={styles.inboxMetaRow}>
                        <View
                          style={[
                            styles.reasonTag,
                            item.reason === 'mention'
                              ? styles.reasonMention
                              : styles.reasonReply,
                          ]}
                        >
                          <Text
                            style={[
                              styles.reasonText,
                              item.reason === 'mention'
                                ? styles.reasonMentionText
                                : styles.reasonReplyText,
                            ]}
                          >
                            {item.reason === 'mention' ? '@了你' : '回复了你'}
                          </Text>
                        </View>
                        <Text style={styles.inboxAuthor} numberOfLines={1}>
                          {item.message.author}
                        </Text>
                      </View>
                      <Text style={styles.inboxExcerpt} numberOfLines={2}>
                        {item.message.body}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>

            {/* Server Settings Shortcut */}
            <Pressable
              onPress={() => {
                onClose();
                onOpenSettings();
              }}
              style={({ pressed }) => [
                styles.settingsRow,
                pressed && styles.pressedSurface,
              ]}
            >
              <Server size={16} color={colors.brandMuted} strokeWidth={1.9} />
              <Text style={styles.settingsLabel}>服务器地址</Text>
              <Text style={styles.settingsHost} numberOfLines={1}>
                {apiHost}
              </Text>
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.overlay,
  },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    maxHeight: '84%',
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 16,
  },
  handleWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 4,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.inputBorder,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderSubtle,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressedSurface: {
    backgroundColor: colors.surface,
  },
  body: {
    flexGrow: 0,
  },
  bodyContent: {
    padding: 18,
    gap: 18,
  },
  profileCard: {
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 14,
    gap: 14,
  },
  profileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  largeAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  largeAvatarText: {
    fontSize: 20,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  nameColumn: {
    flex: 1,
    gap: 4,
  },
  fieldLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.textMuted,
  },
  nameInput: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  colorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  colorLabel: {
    fontSize: 12.5,
    color: colors.textMuted,
  },
  swatches: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  swatch: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchSelected: {
    borderWidth: 2,
    borderColor: colors.text,
  },
  inboxSection: {
    gap: 10,
  },
  inboxHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  inboxTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  inboxTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  countBadge: {
    backgroundColor: colors.danger,
    borderRadius: radius.pill,
    paddingHorizontal: 6,
    paddingVertical: 1,
    minWidth: 18,
    alignItems: 'center',
  },
  countBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  refreshBtn: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyInbox: {
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    padding: 14,
  },
  emptyInboxText: {
    fontSize: 13,
    color: colors.textMeta,
    lineHeight: 19,
  },
  inboxList: {
    gap: 8,
  },
  inboxItem: {
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    padding: 12,
    gap: 6,
  },
  inboxItemPressed: {
    backgroundColor: colors.surface,
  },
  inboxItemTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  inboxDocTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  inboxTime: {
    fontSize: 11.5,
    color: colors.textFooter,
  },
  inboxMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  reasonTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  reasonMention: {
    backgroundColor: colors.warningBg,
  },
  reasonReply: {
    backgroundColor: colors.surface,
  },
  reasonText: {
    fontSize: 11,
    fontWeight: '600',
  },
  reasonMentionText: {
    color: colors.warning,
  },
  reasonReplyText: {
    color: colors.brand,
  },
  inboxAuthor: {
    fontSize: 12.5,
    fontWeight: '500',
    color: colors.textMuted,
  },
  inboxExcerpt: {
    fontSize: 13.5,
    color: colors.textBody,
    lineHeight: 19,
  },
  settingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  settingsLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.text,
  },
  settingsHost: {
    flex: 1,
    textAlign: 'right',
    fontSize: 12.5,
    color: colors.textMeta,
  },
});
