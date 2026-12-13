import { useCallback, useEffect, useState, type FormEvent, type KeyboardEvent } from "react";
import { type DocumentSession } from "@formd/client";
import { MAX_COMMENT_LENGTH, resolveSelection } from "@formd/shared";
import { type RelativeSelection } from "@formd/shared";
import { MessageSquare, X } from "lucide-react";
import { Button } from "../../ui";
import styles from "./CommentsPanel.module.css";

export function CommentsPanel({
  session,
  activeThreadId,
  editable,
  draft,
  onClose,
  onDraftChange,
  onLocate,
}: {
  session: DocumentSession;
  activeThreadId?: string;
  editable: boolean;
  draft: RelativeSelection | null;
  onClose: () => void;
  onDraftChange: (anchor: RelativeSelection | null) => void;
  onLocate: (anchor: RelativeSelection) => void;
}) {
  const [threads, setThreads] = useState(() => session.comments.list());
  const [error, setError] = useState("");
  const scrollToThread = useCallback((element: HTMLElement | null) => {
    element?.scrollIntoView({ block: "nearest" });
  }, []);
  useEffect(() => {
    const update = () => setThreads(session.comments.list());
    const unsubscribe = session.comments.subscribe(update);
    update();

    return unsubscribe;
  }, [session]);

  function excerpt(anchor: RelativeSelection | null, quote?: string) {
    if (!anchor) return "全文评论";
    const selection = resolveSelection(session.text, anchor);
    if (!selection || selection.anchor === selection.head) return quote || "原文已移除或为空";
    const from = Math.min(selection.anchor, selection.head);

    return session.text
      .toString()
      .slice(from, Math.min(from + 180, Math.max(selection.anchor, selection.head)));
  }

  function submit(event: FormEvent<HTMLFormElement>, send: (body: string) => void) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = String(new FormData(form).get("body") ?? "");
    if (!editable || !body.trim()) return;

    try {
      send(body);
      form.reset();
      setError("");
    } catch {
      setError("无法提交评论，请检查线程状态后重试。");
    }
  }

  function handleTextareaKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  return (
    <aside className={styles.panel} aria-label="文档评论">
      <header className={styles.header}>
        <h2 className={styles.title}>
          <MessageSquare size={15} />
          <span>评论</span>
        </h2>
        <Button className={styles.closeBtn} aria-label="关闭评论" onClick={onClose}>
          <X size={15} />
        </Button>
      </header>
      {editable && draft && (
        <form
          onSubmit={(event) =>
            submit(event, (body) => {
              session.comments.create(draft, body);
              onDraftChange(null);
            })
          }
        >
          <blockquote>{excerpt(draft)}</blockquote>
          <textarea
            autoFocus
            name="body"
            aria-label="新评论"
            placeholder="输入评论，使用 @ 提及协作者（Ctrl/Cmd + Enter 发送）"
            maxLength={MAX_COMMENT_LENGTH}
            onKeyDown={handleTextareaKeyDown}
            required
          />
          <div className={styles.actions}>
            <Button type="button" onClick={() => onDraftChange(null)}>
              取消
            </Button>
            <Button type="submit" className={styles.primary}>
              发布评论
            </Button>
          </div>
        </form>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {!threads.length && !draft && (
        <p className={styles.empty}>暂无评论，选中正文即可添加评论。</p>
      )}
      {threads.map((thread) => (
        <article
          className={styles.thread}
          key={thread.id}
          aria-current={activeThreadId === thread.id ? "true" : undefined}
          ref={activeThreadId === thread.id ? scrollToThread : undefined}
        >
          <button
            type="button"
            className={styles.anchor}
            disabled={!thread.anchor}
            onClick={() => {
              if (thread.anchor) onLocate(thread.anchor);
            }}
          >
            {excerpt(thread.anchor, thread.quote)}
          </button>
          {thread.messages.map((message, index) => (
            <div className={styles.message} key={index}>
              <strong>{message.author}</strong>
              <p>{message.body}</p>
            </div>
          ))}
          {editable && !thread.resolved && (
            <form
              onSubmit={(event) => submit(event, (body) => session.comments.reply(thread.id, body))}
            >
              <textarea
                name="body"
                aria-label="回复内容"
                placeholder="输入回复（Ctrl/Cmd + Enter 发送）"
                maxLength={MAX_COMMENT_LENGTH}
                onKeyDown={handleTextareaKeyDown}
                required
              />
              <Button type="submit" className={styles.primary}>
                回复
              </Button>
            </form>
          )}
          {thread.resolved && <p className={styles.resolved}>已解决</p>}
          {editable && (
            <Button
              type="button"
              onClick={() => session.comments.setResolved(thread.id, !thread.resolved)}
            >
              {thread.resolved ? "重新打开" : "标记为已解决"}
            </Button>
          )}
        </article>
      ))}
    </aside>
  );
}
