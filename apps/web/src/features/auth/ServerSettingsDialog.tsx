import { RotateCcw, Server, X } from "lucide-react";
import { type FormEvent, useState } from "react";
import { normalizeServerUrl } from "@formd/shared";
import { useBackend } from "../../lib/backend";
import { Button, Input } from "../../ui";
import styles from "../workspace/workspace.module.css";

export function ServerSettingsDialog({ onClose }: { onClose: () => void }) {
  const { url, defaultUrl, save } = useBackend();
  const [draft, setDraft] = useState(url);
  const [error, setError] = useState("");

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");

    let next: string;

    try {
      next = normalizeServerUrl(draft);
    } catch (err) {
      setError(err instanceof Error ? err.message : "请输入有效的服务器地址");

      return;
    }

    save(next);
    onClose();
  }

  return (
    <div
      className={styles["modal-backdrop"]}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-label="服务器设置"
        style={{ maxWidth: 460, width: "92vw" }}
      >
        <div
          style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}
        >
          <h2 style={{ display: "flex", alignItems: "center", gap: 8, margin: 0 }}>
            <Server size={18} /> 服务器设置
          </h2>
          <Button className={styles["icon-action"]} aria-label="关闭" onClick={onClose}>
            <X size={16} />
          </Button>
        </div>

        <p style={{ margin: "8px 0 14px", fontSize: 13, opacity: 0.8 }}>
          输入你要连接的 Formd 后端服务地址。切换服务器后将重置当前工作区并重新检查登录状态。
        </p>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
            <span>后端地址</span>
            <Input
              autoFocus
              type="url"
              placeholder={defaultUrl}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                if (error) setError("");
              }}
            />
          </label>

          {error && (
            <p className={styles.error} role="alert" style={{ margin: 0 }}>
              {error}
            </p>
          )}

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              marginTop: 4,
            }}
          >
            <Button
              type="button"
              onClick={() => {
                setDraft(defaultUrl);
                setError("");
              }}
              disabled={draft.trim().replace(/\/+$/, "") === defaultUrl}
            >
              <RotateCcw size={14} /> 恢复默认
            </Button>
            <div style={{ display: "flex", gap: 8 }}>
              <Button type="button" onClick={onClose}>
                取消
              </Button>
              <Button type="submit" className={styles.primary}>
                保存并切换
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
