import { FormdApi, type DocumentSession } from "@formd/client";
import type { SharedDocumentView } from "@formd/shared";
import { useEffect, useState } from "react";
import { Button } from "../../ui";
import { API_BASE_URL } from "../auth/authClient";
import { MarkdownEditor } from "../editor/MarkdownEditor";
import styles from "./sharing.module.css";

const publicClient = new FormdApi(API_BASE_URL, { credentials: "omit" });

export function SharedDocumentPage({ token }: { token: string }) {
  const [doc, setDoc] = useState<SharedDocumentView | null>(null);
  const [session, setSession] = useState<DocumentSession | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let liveSession: DocumentSession | null = null;
    setLoading(true);
    setError("");
    void publicClient.shared
      .get(token)
      .then((view) => {
        if (!active) return;
        setDoc(view);
        liveSession = publicClient.connect(view.id, undefined, { shareToken: token });
        setSession(liveSession);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "分享链接无效或已过期");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      liveSession?.destroy();
    };
  }, [token]);

  return (
    <div className={styles.sharedPage}>
      <header className={styles.sharedHeader}>
        <div className={styles.sharedTitle}>
          <span>{doc?.title || "共享文档"}</span>
          <span className={styles.badge}>公开只读</span>
        </div>
        <Button onClick={() => (location.href = location.origin + location.pathname)}>
          打开 Formd 工作区
        </Button>
      </header>
      <div className={styles.readOnlyBanner}>
        你正在通过只读分享链接浏览此文档，远端编辑会实时同步显示。
      </div>
      <main className={styles.sharedBody}>
        {loading && <p className={styles.empty}>正在加载文档...</p>}
        {error && (
          <div className={styles.error} role="alert">
            {error}
          </div>
        )}
        {doc && session && (
          <MarkdownEditor
            key={doc.id}
            session={session}
            readOnly={true}
            onDocumentSizeChange={() => {}}
            onComment={() => {}}
          />
        )}
      </main>
    </div>
  );
}
