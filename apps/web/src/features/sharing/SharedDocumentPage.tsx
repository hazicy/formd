import { FormdApi, type DocumentSession } from "@formd/client";
import type { SharedDocumentView } from "@formd/shared";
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
        setError(err instanceof Error ? err.message : "分享链接无效或已过期");
      });

    return () => {
      active = false;
      liveSession?.destroy();
    };
  }, [publicClient, token]);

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
