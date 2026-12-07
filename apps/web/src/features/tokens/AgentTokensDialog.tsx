import { type FormdApi } from "@formd/client";
import { type ApiTokenMeta, type CreatedApiToken } from "@formd/shared";
import { Check, Copy, KeyRound, Trash2, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Button, Input } from "../../ui";
import styles from "../workspace/workspace.module.css";

function buildMcpConfig(baseUrl: string, token: string, agentName: string) {
  return JSON.stringify(
    {
      mcpServers: {
        formd: {
          command: "pnpm",
          args: ["--filter", "@formd/mcp", "start"],
          env: {
            FORMD_API_URL: baseUrl,
            FORMD_API_TOKEN: token,
            FORMD_AGENT_NAME: agentName,
          },
        },
      },
    },
    null,
    2,
  );
}

export function AgentTokensDialog({
  client,
  onClose,
  notify,
}: {
  client: FormdApi;
  onClose: () => void;
  notify: (message: string) => void;
}) {
  const [tokens, setTokens] = useState<ApiTokenMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<CreatedApiToken | null>(null);
  const [copiedKey, setCopiedKey] = useState<"token" | "mcp" | null>(null);

  useEffect(() => {
    let cancelled = false;
    void client.tokens
      .list()
      .then((list) => {
        if (!cancelled) setTokens(list);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [client]);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    setError("");

    try {
      const next = await client.tokens.create(trimmed);
      setCreated(next);
      setName("");
      setTokens((prev) => [next, ...prev]);
      notify("已生成 Agent 令牌，请立即复制保存");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke(token: ApiTokenMeta) {
    setBusy(true);
    setError("");

    try {
      await client.tokens.revoke(token.id);
      setTokens((prev) => prev.filter((item) => item.id !== token.id));
      if (created?.id === token.id) setCreated(null);
      notify(`已吊销令牌「${token.name}」`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function copyText(text: string, kind: "token" | "mcp") {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(kind);
      notify(kind === "mcp" ? "已复制 MCP 配置 JSON" : "已复制令牌");
      setTimeout(() => setCopiedKey((current) => (current === kind ? null : current)), 2000);
    } catch {
      notify("复制失败，请手动选择复制");
    }
  }

  const mcpJson = created
    ? buildMcpConfig(client.baseUrl || window.location.origin, created.token, created.name)
    : "";

  return (
    <div
      className={styles["modal-backdrop"]}
      role="dialog"
      aria-modal="true"
      aria-label="Agent 令牌"
    >
      <div className={styles.modal} style={{ maxWidth: 540, width: "92vw" }}>
        <div
          style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}
        >
          <h2 style={{ display: "flex", alignItems: "center", gap: 8, margin: 0 }}>
            <KeyRound size={18} /> Agent 令牌与 MCP 配置
          </h2>
          <Button className={styles["icon-action"]} aria-label="关闭" onClick={onClose}>
            <X size={16} />
          </Button>
        </div>

        <p style={{ margin: "8px 0 12px", fontSize: 13, opacity: 0.8 }}>
          为外部 Agent（Claude Code、Cursor、VS Code 等）生成长效令牌，明文仅在创建时展示一次。
        </p>

        <form onSubmit={handleCreate} style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          <Input
            placeholder="令牌名称，例如 Claude Code"
            value={name}
            maxLength={80}
            disabled={busy}
            onChange={(event) => setName(event.target.value)}
          />
          <Button type="submit" className={styles.primary} disabled={busy || !name.trim()}>
            生成令牌
          </Button>
        </form>

        {error && <p className={styles.error}>{error}</p>}

        {created && (
          <div
            style={{
              padding: 12,
              borderRadius: 8,
              border: "1px solid var(--border, #e5e7eb)",
              marginBottom: 14,
              fontSize: 12,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 6,
              }}
            >
              <strong>新令牌（仅显示一次）</strong>
              <div style={{ display: "flex", gap: 6 }}>
                <Button onClick={() => void copyText(created.token, "token")}>
                  {copiedKey === "token" ? <Check size={14} /> : <Copy size={14} />} 复制令牌
                </Button>
                <Button className={styles.primary} onClick={() => void copyText(mcpJson, "mcp")}>
                  {copiedKey === "mcp" ? <Check size={14} /> : <Copy size={14} />} 复制 MCP 配置
                </Button>
              </div>
            </div>
            <code style={{ display: "block", wordBreak: "break-all", marginBottom: 8 }}>
              {created.token}
            </code>
            <pre
              style={{
                margin: 0,
                padding: 8,
                borderRadius: 6,
                overflowX: "auto",
                background: "var(--surface-subtle, rgba(127,127,127,0.08))",
              }}
            >
              {mcpJson}
            </pre>
          </div>
        )}

        <div style={{ maxHeight: 240, overflowY: "auto" }}>
          {loading ? (
            <p style={{ fontSize: 13, opacity: 0.7 }}>正在加载令牌…</p>
          ) : tokens.length === 0 ? (
            <p style={{ fontSize: 13, opacity: 0.7 }}>暂无有效令牌</p>
          ) : (
            <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 8 }}>
              {tokens.map((token) => (
                <li
                  key={token.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    padding: "8px 10px",
                    borderRadius: 6,
                    border: "1px solid var(--border, #e5e7eb)",
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 500, fontSize: 13 }}>{token.name}</div>
                    <div style={{ fontSize: 12, opacity: 0.7 }}>
                      <code>{token.tokenPrefix}…</code>
                      {token.lastUsedAt
                        ? ` · 最近使用 ${new Date(token.lastUsedAt).toLocaleString()}`
                        : " · 尚未使用"}
                    </div>
                  </div>
                  <Button
                    className={styles["icon-action"]}
                    aria-label={`吊销 ${token.name}`}
                    title="吊销令牌"
                    disabled={busy}
                    onClick={() => void handleRevoke(token)}
                  >
                    <Trash2 size={15} />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
