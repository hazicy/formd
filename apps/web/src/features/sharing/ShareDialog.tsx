import { Dialog } from "@base-ui/react/dialog";
import { type FormdApi } from "@formd/client";
import type {
  CollaboratorRole,
  DocumentMember,
  DocumentRole,
  PublicShareAccess,
  PublicShareState,
} from "@formd/shared";
import { Copy, Globe, Lock, RefreshCw, Trash2, UserPlus, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Button, Input, SelectField } from "../../ui";
import styles from "./sharing.module.css";

const ROLE_OPTIONS = [
  { value: "editor", label: "可编辑" },
  { value: "viewer", label: "仅查看" },
];

const PUBLIC_ACCESS_OPTIONS = [
  { value: "off", label: "仅文档成员可访问" },
  { value: "viewer", label: "互联网获得链接的人可阅读" },
  { value: "editor", label: "互联网获得链接的人可编辑" },
];

interface ShareDialogProps {
  client: FormdApi;
  documentId: string;
  role: DocumentRole;
  onClose: () => void;
  notify: (message: string) => void;
}

export function ShareDialog({ client, documentId, role, onClose, notify }: ShareDialogProps) {
  const isOwner = role === "owner";
  const [members, setMembers] = useState<DocumentMember[]>([]);
  const [publicShare, setPublicShare] = useState<PublicShareState>({
    access: "off",
    token: null,
    updatedAt: null,
  });
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<CollaboratorRole>("editor");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void Promise.all([
      client.members.list(documentId),
      isOwner
        ? client.publicShare.get(documentId)
        : Promise.resolve<PublicShareState>({ access: "off", token: null, updatedAt: null }),
    ])
      .then(([memberList, shareState]) => {
        if (!active) return;
        setMembers(memberList);
        setPublicShare(shareState);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "加载共享信息失败");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [client, documentId, isOwner]);

  async function handleInvite(event: FormEvent) {
    event.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setError("");

    try {
      const added = await client.members.add(documentId, email.trim(), inviteRole);
      setMembers((prev) => {
        const exists = prev.some((m) => m.userId === added.userId);

        return exists ? prev.map((m) => (m.userId === added.userId ? added : m)) : [...prev, added];
      });
      setEmail("");
      notify("已添加协作者");
    } catch (err) {
      setError(err instanceof Error ? err.message : "添加协作者失败");
    } finally {
      setBusy(false);
    }
  }

  async function handleRoleChange(userId: string, nextRole: CollaboratorRole) {
    setBusy(true);
    setError("");

    try {
      const updated = await client.members.updateRole(documentId, userId, nextRole);
      setMembers((prev) => prev.map((m) => (m.userId === userId ? updated : m)));
      notify("权限已更新");
    } catch (err) {
      setError(err instanceof Error ? err.message : "更新权限失败");
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveMember(userId: string) {
    setBusy(true);
    setError("");

    try {
      await client.members.remove(documentId, userId);
      setMembers((prev) => prev.filter((m) => m.userId !== userId));
      notify("已移除协作者");
    } catch (err) {
      setError(err instanceof Error ? err.message : "移除协作者失败");
    } finally {
      setBusy(false);
    }
  }

  const isPublic = publicShare.access !== "off" && Boolean(publicShare.token);
  const shareUrl = isPublic
    ? `${location.origin}${location.pathname}?share=${encodeURIComponent(publicShare.token!)}`
    : location.href;

  async function handlePublicAccessChange(next: PublicShareAccess) {
    setBusy(true);
    setError("");

    try {
      const updated = await client.publicShare.set(documentId, next);
      setPublicShare(updated);
      notify(
        next === "off"
          ? "已设为仅文档成员可访问"
          : next === "editor"
            ? "已设为互联网获得链接的人可编辑"
            : "已设为互联网获得链接的人可阅读",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "更新链接权限失败");
    } finally {
      setBusy(false);
    }
  }

  async function handleResetLink() {
    setBusy(true);
    setError("");

    try {
      const updated = await client.publicShare.reset(documentId);
      setPublicShare(updated);

      if (updated.token) {
        const url = `${location.origin}${location.pathname}?share=${encodeURIComponent(updated.token)}`;
        await copyText(url, "链接已重置并复制，旧链接已失效");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "重置链接失败");
    } finally {
      setBusy(false);
    }
  }

  async function copyText(text: string, message: string) {
    try {
      await navigator.clipboard.writeText(text);
      notify(message);
    } catch {
      setError("复制失败，请手动复制");
    }
  }

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup className={styles.dialog} aria-label="分享与权限管理">
          <div className={styles.header}>
            <Dialog.Title>分享与权限</Dialog.Title>
            <Button aria-label="关闭" onClick={onClose}>
              <X size={16} />
            </Button>
          </div>

          {error && (
            <div className={styles.error} role="alert">
              {error}
            </div>
          )}

          {isOwner && (
            <form className={styles.section} onSubmit={handleInvite}>
              <p className={styles.sectionTitle}>添加协作者</p>
              <div className={styles.inviteRow}>
                <Input
                  type="email"
                  placeholder="输入已注册用户的邮箱"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={busy}
                  required
                />
                <SelectField
                  label="协作者角色"
                  value={inviteRole}
                  options={ROLE_OPTIONS}
                  onChange={(next) => {
                    if (next) setInviteRole(next as CollaboratorRole);
                  }}
                  disabled={busy}
                />
                <Button type="submit" disabled={busy || !email.trim()}>
                  <UserPlus size={14} />
                  <span>添加</span>
                </Button>
              </div>
            </form>
          )}

          <div className={styles.section}>
            <p className={styles.sectionTitle}>文档成员</p>
            {loading ? (
              <span className={styles.empty}>加载中...</span>
            ) : (
              <div className={styles.list}>
                {members.map((member) => (
                  <div key={member.userId} className={styles.row}>
                    <div className={styles.memberInfo}>
                      <span className={styles.memberName}>{member.name}</span>
                      <span className={styles.memberEmail}>{member.email}</span>
                    </div>
                    <div className={styles.rowActions}>
                      {member.role === "owner" ? (
                        <span className={styles.badge}>所有者</span>
                      ) : isOwner ? (
                        <>
                          <SelectField
                            label={`${member.name} 的权限`}
                            value={member.role}
                            options={ROLE_OPTIONS}
                            onChange={(next) => {
                              if (next)
                                void handleRoleChange(member.userId, next as CollaboratorRole);
                            }}
                            disabled={busy}
                          />
                          <Button
                            aria-label={`移除 ${member.name}`}
                            onClick={() => void handleRemoveMember(member.userId)}
                            disabled={busy}
                          >
                            <Trash2 size={14} />
                          </Button>
                        </>
                      ) : (
                        <span className={styles.badge}>
                          {member.role === "editor" ? "可编辑" : "仅查看"}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {isOwner && (
            <div className={styles.section}>
              <p className={styles.sectionTitle}>链接分享</p>
              <div className={styles.row}>
                <div className={styles.memberInfo}>
                  <span
                    className={styles.memberName}
                    style={{ display: "flex", alignItems: "center", gap: 6 }}
                  >
                    {isPublic ? <Globe size={14} /> : <Lock size={14} />}
                    {publicShare.access === "editor"
                      ? "互联网获得链接的人可编辑"
                      : isPublic
                        ? "互联网获得链接的人可阅读"
                        : "仅文档成员可访问"}
                  </span>
                  <span className={styles.memberEmail}>
                    {publicShare.access === "editor"
                      ? "任何获得链接的人均可协作编辑"
                      : isPublic
                        ? "任何获得链接的人均可免登录阅读"
                        : "只有上方文档成员登录后可访问"}
                  </span>
                </div>
                <div className={styles.rowActions}>
                  <SelectField
                    label="链接权限"
                    value={publicShare.access}
                    options={PUBLIC_ACCESS_OPTIONS}
                    onChange={(next) => {
                      if (next) void handlePublicAccessChange(next as PublicShareAccess);
                    }}
                    disabled={busy || loading}
                  />
                  {isPublic && (
                    <Button
                      aria-label="重置链接"
                      title="重置链接（旧链接将立即失效）"
                      onClick={() => void handleResetLink()}
                      disabled={busy}
                    >
                      <RefreshCw size={14} />
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className={styles.header}>
            <Button
              onClick={() => void copyText(shareUrl, "链接已复制")}
              disabled={busy || loading}
            >
              <Copy size={14} />
              <span>复制链接</span>
            </Button>
            <Button onClick={onClose}>完成</Button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
