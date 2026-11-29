import type { ConnectionStatus, PersistenceStatus } from '@formd/client';
import type { PresenceMember } from '@formd/shared';
import { LocateFixed, Users } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  colors,
  radius,
} from '../../components/ui';

function statusMeta(
  status: ConnectionStatus,
  persistenceStatus: PersistenceStatus,
) {
  switch (status) {
    case 'connected':
      return {
        dot: colors.success,
        short: persistenceStatus === 'saving' ? '保存中' : '已同步',
        detail:
          persistenceStatus === 'saving'
            ? '实时同步已连接 · 正在保存…'
            : persistenceStatus === 'failed'
              ? '实时同步已连接 · 保存失败'
              : '实时同步已连接 · 已保存',
      };
    case 'offline':
      return {
        dot: colors.warning,
        short: '离线',
        detail: '当前离线 · 修改暂存在本地内存，恢复网络后自动同步',
      };
    case 'deleted':
      return {
        dot: colors.danger,
        short: '已删除',
        detail: '该文档已被删除',
      };
    case 'error':
      return {
        dot: colors.danger,
        short: '异常',
        detail: '同步连接异常，建议先导出备份',
      };
    default:
      return {
        dot: colors.warning,
        short: '连接中',
        detail: '正在建立实时协同连接…',
      };
  }
}

function initialChar(name: string) {
  const trimmed = name.trim();
  return trimmed ? trimmed.slice(0, 1).toUpperCase() : '?';
}

export function PresencePill({
  status,
  persistenceStatus,
  members,
  connectionId,
  onJumpToMember,
}: {
  status: ConnectionStatus;
  persistenceStatus: PersistenceStatus;
  members: readonly PresenceMember[];
  connectionId: string;
  onJumpToMember: (member: PresenceMember) => boolean;
}) {
  const [open, setOpen] = useState(false);
  const meta = statusMeta(status, persistenceStatus);
  const visibleMembers = members.slice(0, 3);
  const extraCount = Math.max(0, members.length - visibleMembers.length);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="查看实时协作状态"
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.pill, pressed && styles.pillPressed]}
      >
        <View style={[styles.dot, { backgroundColor: meta.dot }]} />
        {visibleMembers.length > 0 ? (
          <View style={styles.avatarStack}>
            {visibleMembers.map((member, index) => (
              <View
                key={member.id}
                style={[
                  styles.avatar,
                  { backgroundColor: member.user.color },
                  index > 0 && styles.avatarOverlap,
                ]}
              >
                <Text style={styles.avatarText}>
                  {initialChar(member.user.name)}
                </Text>
              </View>
            ))}
            {extraCount > 0 && (
              <View style={[styles.avatar, styles.extraAvatar, styles.avatarOverlap]}>
                <Text style={styles.extraAvatarText}>+{extraCount}</Text>
              </View>
            )}
          </View>
        ) : (
          <Text style={styles.shortLabel}>{meta.short}</Text>
        )}
      </Pressable>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle>协作与同步</DialogTitle>
          <DialogDescription>{meta.detail}</DialogDescription>

          <View style={styles.sectionHeader}>
            <Users size={14} color={colors.textMuted} strokeWidth={2} />
            <Text style={styles.sectionTitle}>
              在线协作者（{members.length}）
            </Text>
          </View>

          {members.length === 0 ? (
            <Text style={styles.emptyText}>
              {status === 'connected'
                ? '当前没有其他协作者在线。'
                : '连接建立后将显示在线协作者。'}
            </Text>
          ) : (
            <View style={styles.memberList}>
              {members.map((member) => {
                const isSelf = member.id === connectionId;
                const canJump = !isSelf && Boolean(member.selection);
                return (
                  <Pressable
                    key={member.id}
                    disabled={!canJump}
                    onPress={() => {
                      if (onJumpToMember(member)) setOpen(false);
                    }}
                    style={({ pressed }) => [
                      styles.memberRow,
                      canJump && pressed && styles.memberRowPressed,
                    ]}
                  >
                    <View
                      style={[
                        styles.memberAvatar,
                        { backgroundColor: member.user.color },
                      ]}
                    >
                      <Text style={styles.memberAvatarText}>
                        {initialChar(member.user.name)}
                      </Text>
                    </View>
                    <View style={styles.memberInfo}>
                      <Text style={styles.memberName} numberOfLines={1}>
                        {member.user.name}
                        {isSelf ? '（我）' : ''}
                      </Text>
                      <Text style={styles.memberMeta}>
                        {isSelf
                          ? '当前设备'
                          : member.selection
                            ? '正在编辑 · 点击定位光标'
                            : '在线查看中'}
                      </Text>
                    </View>
                    {canJump && (
                      <LocateFixed
                        size={16}
                        color={colors.brandMuted}
                        strokeWidth={2}
                      />
                    )}
                  </Pressable>
                );
              })}
            </View>
          )}

          <View style={styles.footer}>
            <Button label="关闭" variant="subtle" onPress={() => setOpen(false)} />
          </View>
        </DialogContent>
      </Dialog>
    </>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  pillPressed: {
    opacity: 0.72,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  shortLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textMuted,
  },
  avatarStack: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  avatarOverlap: {
    marginLeft: -6,
  },
  avatarText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.brandForeground,
  },
  extraAvatar: {
    backgroundColor: colors.brandMuted,
  },
  extraAvatarText: {
    fontSize: 9,
    fontWeight: '700',
    color: colors.brandForeground,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
  },
  emptyText: {
    fontSize: 13,
    color: colors.textMeta,
    paddingVertical: 6,
  },
  memberList: {
    gap: 8,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  memberRowPressed: {
    opacity: 0.72,
  },
  memberAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberAvatarText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.brandForeground,
  },
  memberInfo: {
    flex: 1,
    gap: 2,
  },
  memberName: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  memberMeta: {
    fontSize: 11,
    color: colors.textMeta,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 2,
  },
});
