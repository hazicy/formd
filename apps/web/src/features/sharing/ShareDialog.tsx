import { type FormdApi } from "@formd/client";
import type {
  CollaboratorRole,
  DocumentMember,
  DocumentRole,
  DocumentShareLink,
} from "@formd/shared";
import { Copy, Link2, Trash2, UserPlus, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Button, Input } from "../../ui";
import styles from "./sharing.module.css";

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
  const [links, setLinks] = useState<DocumentShareLink[]>([]);
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<CollaboratorRole>("editor");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void Promise.all([
      client.members.list(documentId),
      isOwner ? client.shareLinks.list(documentId) : Promise.resolve([]),
    ])
      .then(([memberList, linkList]) => {
        if (!active) return;
        setMembers(memberList);
        setLinks(linkList);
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

  async function handleCreateLink() {
    setBusy(true);
    setError("");
    try {
      const created = await client.shareLinks.create(documentId);
      setLinks((prev) => [created, ...prev]);
      notify("已生成只读分享链接");
    } catch (err) {
      setError(err instanceof Error ? err.message : "创建分享链接失败");
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeLink(linkId: string) {
    setBusy(true);
    setError("");
    try {
      await client.shareLinks.revoke(documentId, linkId);
      setLinks((prev) => prev.filter((l) => l.id !== linkId));
      notify("已吊销分享链接");
    } catch (err) {
      setError(err instanceof Error ? err.message : "吊销链接失败");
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
    <div className={styles.backdrop} role="dialog" aria-modal="true" aria-label="分享与权限管理">
      <div className={styles.dialog}>
        <div className={styles.header}>
          <h2>分享与权限</h2>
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
              <select
                className={styles.select}
                aria-label="协作者角色"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as CollaboratorRole)}
                disabled={busy}
              >
                <option value="editor">可编辑</option>
                <option value="viewer">仅查看</option>
              </select>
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
                        <select
                          className={styles.select}
                          aria-label={`${member.name} 的权限`}
                          value={member.role}
                          onChange={(e) =>
                            void handleRoleChange(member.userId, e.target.value as CollaboratorRole)
                          }
                          disabled={busy}
                        >
                          <option value="editor">可编辑</option>
                          <option value="viewer">仅查看</option>
                        </select>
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
            <div className={styles.header}>
              <p className={styles.sectionTitle}>公开只读分享链接</p>
              <Button onClick={() => void handleCreateLink()} disabled={busy}>
                <Link2 size={14} />
                <span>生成链接</span>
              </Button>
            </div>
            {links.length === 0 ? (
              <span className={styles.empty}>暂无有效分享链接，生成后任何人均可只读访问。</span>
            ) : (
              <div className={styles.list}>
                {links.map((link) => {
                  const shareUrl = `${location.origin}${location.pathname}?share=${encodeURIComponent(link.token)}`;
                  return (
                    <div key={link.id} className={styles.row}>
                      <span className={styles.linkUrl} title={shareUrl}>
                        {shareUrl}
                      </span>
                      <div className={styles.rowActions}>
                        <Button
                          aria-label="复制分享链接"
                          onClick={() => void copyText(shareUrl, "只读分享链接已复制")}
                        >
                          <Copy size={14} />
                        </Button>
                        <Button
                          aria-label="吊销分享链接"
                          onClick={() => void handleRevokeLink(link.id)}
                          disabled={busy}
                        >
                          <Trash2 size={14} />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className={styles.header}>
          <Button onClick={() => void copyText(location.href, "文档链接已复制")}>
            <Copy size={14} />
            <span>复制协作者链接</span>
          </Button>
          <Button onClick={onClose}>完成</Button>
        </div>
      </div>
    </div>
  );
}
