import { FormdApi, type DocumentSession } from "@formd/client";
import type { SharedDocumentView } from "@formd/shared";
import { Lock } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useBackend } from "../../lib/backend";
import { Button } from "../../ui";
import { MarkdownEditor } from "../editor/MarkdownEditor";
import styles from "./sharing.module.css";

export function SharedDocumentPage({ token }: { token: string }) {
  const { url } = useBackend();
  const publicClient = useMemo(() => new FormdApi(url, { credentials: "omit" }), [url]);
  const [doc, setDoc] = useState<SharedDocumentView | null>(null);
  const [session, setSession] = useState<DocumentSession | null>(null);
  const [error, setError] = useState("");
  const loading = !doc && !error;
  const isEditable = doc?.role === "editor";

  useEffect(() => {
    let active = true;
    let liveSession: DocumentSession | null = null;
    void publicClient.shared
      .get(token)
      .then((view) => {
        if (!active) return;
        setError("");
        setDoc(view);
        liveSession = publicClient.connect(view.id, undefined, { shareToken: token });
        setSession(liveSession);
      })
      .catch((err) => {
        if (!active) return;
        setDoc(null);
        setError(err instanceof Error ? err.message : "分享链接无效或已关闭");
      });

    return () => {
      active = false;
      liveSession?.destroy();
    };
  }, [publicClient, token]);

  const goSignIn = () => {
    location.href = location.origin + location.pathname;
  };

  return (
    <div className={styles.sharedPage}>
      <header className={styles.sharedHeader}>
        <div className={styles.sharedTitle}>
          <span>{doc?.title || "共享文档"}</span>
          {doc && <span className={styles.badge}>{isEditable ? "公开可编辑" : "公开只读"}</span>}
        </div>
        <Button onClick={goSignIn}>打开 Formd 工作区</Button>
      </header>
      {doc && (
        <div className={styles.readOnlyBanner}>
          {isEditable
            ? "你正在通过公开链接协作编辑此文档，修改会实时同步。"
            : "你正在通过只读分享链接浏览此文档，远端编辑会实时同步显示。"}
        </div>
      )}
      <main className={styles.sharedBody}>
        {loading && <p className={styles.empty}>正在加载文档...</p>}
        {error && (
          <div
            role="alert"
            style={{
              maxWidth: 420,
              margin: "64px auto",
              padding: "28px 24px",
              borderRadius: 12,
              border: "1px solid var(--border, #e2e8f0)",
              textAlign: "center",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 12,
            }}
          >
            <Lock size={28} style={{ opacity: 0.6 }} />
            <h2 style={{ margin: 0, fontSize: 18 }}>没有访问权限</h2>
            <p style={{ margin: 0, fontSize: 13, color: "var(--muted, #64748b)", lineHeight: 1.6 }}>
              该分享链接已关闭或失效。如果你已被添加为文档协作者，请登录后访问。
            </p>
            <div style={{ marginTop: 8 }}>
              <Button onClick={goSignIn}>前往登录</Button>
            </div>
          </div>
        )}
        {doc && session && (
          <MarkdownEditor
            key={doc.id}
            session={session}
            readOnly={!isEditable}
            onDocumentSizeChange={() => {}}
            onComment={() => {}}
          />
        )}
      </main>
    </div>
  );
}
