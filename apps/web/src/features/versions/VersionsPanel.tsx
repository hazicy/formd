import { type FormdApi } from "@formd/client";
import type {
  DocumentMeta,
  DocumentRole,
  DocumentVersionDetail,
  DocumentVersionMeta,
  VersionSource,
} from "@formd/shared";
import { History, RotateCcw, Save, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Button, Input, Modal, ModalActions, ModalClose } from "../../ui";
import styles from "./versions.module.css";

const sourceLabels: Record<VersionSource, string> = {
  auto: "自动",
  manual: "手动",
  restore: "恢复",
};

interface VersionsPanelProps {
  client: FormdApi;
  documentId: string;
  role: DocumentRole;
  onClose: () => void;
  onRestored: (doc: DocumentMeta) => void;
  notify: (message: string) => void;
}

export function VersionsPanel({
  client,
  documentId,
  role,
  onClose,
  onRestored,
  notify,
}: VersionsPanelProps) {
  const canEdit = role !== "viewer";
  const [versions, setVersions] = useState<DocumentVersionMeta[]>([]);
  const [selected, setSelected] = useState<DocumentVersionDetail | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [label, setLabel] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void client.versions
      .list(documentId)
      .then((list) => {
        if (!active) return;
        setVersions(list);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "加载版本历史失败");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [client, documentId]);

  async function handleSelect(versionId: string) {
    setError("");
    setLoadingPreview(true);

    try {
      const detail = await client.versions.get(documentId, versionId);
      setSelected(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : "读取版本内容失败");
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");

    try {
      const created = await client.versions.create(documentId, label.trim() || undefined);
      setVersions((prev) => [created, ...prev]);
      setLabel("");
      notify(`已保存版本 v${created.versionNumber}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存版本失败");
    } finally {
      setBusy(false);
    }
  }

  async function handleRestore() {
    if (!selected) return;

    setConfirmRestore(false);
    setBusy(true);
    setError("");

    try {
      const res = await client.versions.restore(documentId, selected.id);
      onRestored(res.document);
      setVersions(await client.versions.list(documentId));
      notify(`已恢复至 v${selected.versionNumber}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "恢复版本失败");
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside className={styles.panel} aria-label="版本历史">
      <div className={styles.header}>
        <h3>
          <History size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
          版本历史
        </h3>
        <Button aria-label="关闭版本历史" onClick={onClose}>
          <X size={15} />
        </Button>
      </div>

      {canEdit && (
        <form className={styles.createForm} onSubmit={handleCreate}>
          <Input
            placeholder="版本备注（可选）"
            maxLength={160}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            disabled={busy}
          />
          <Button type="submit" disabled={busy}>
            <Save size={14} />
            <span>保存</span>
          </Button>
        </form>
      )}

      <div className={styles.body}>
        {error && (
          <div className={styles.error} role="alert">
            {error}
          </div>
        )}
        {loading ? (
          <span className={styles.empty}>加载中...</span>
        ) : versions.length === 0 ? (
          <span className={styles.empty}>暂无历史版本，可点击上方「保存」创建快照。</span>
        ) : (
          versions.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`${styles.item} ${selected?.id === item.id ? styles.itemActive : ""}`}
              onClick={() => void handleSelect(item.id)}
            >
              <div className={styles.itemTop}>
                <span className={styles.versionNum}>
                  v{item.versionNumber}
                  {item.label ? ` · ${item.label}` : ""}
                </span>
                <span className={styles.sourceBadge}>{sourceLabels[item.source]}</span>
              </div>
              <span className={styles.meta}>
                {new Date(item.createdAt).toLocaleString("zh-CN", {
                  month: "2-digit",
                  day: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
                {item.createdByName ? ` · ${item.createdByName}` : ""}
              </span>
            </button>
          ))
        )}
      </div>

      {(selected || loadingPreview) && (
        <div className={styles.preview}>
          <div className={styles.previewHeader}>
            <span className={styles.versionNum}>
              {loadingPreview
                ? "正在加载版本内容…"
                : `预览 v${selected!.versionNumber} · ${selected!.title}`}
            </span>
            {canEdit && selected && !loadingPreview && (
              <Button onClick={() => setConfirmRestore(true)} disabled={busy}>
                <RotateCcw size={13} />
                <span>恢复此版本</span>
              </Button>
            )}
          </div>
          {!loadingPreview && selected && (
            <pre className={styles.previewContent}>{selected.content || "（空文档）"}</pre>
          )}
        </div>
      )}
      {confirmRestore && selected && (
        <Modal
          title={`恢复到 v${selected.versionNumber}`}
          description="确定要将文档恢复到此版本吗？当前内容会自动保留为保护快照。"
          onClose={() => setConfirmRestore(false)}
        >
          <ModalActions>
            <ModalClose render={<Button />}>取消</ModalClose>
            <Button onClick={() => void handleRestore()} disabled={busy}>
              确认恢复
            </Button>
          </ModalActions>
        </Modal>
      )}
    </aside>
  );
}
