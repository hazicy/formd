import { type FormdApi, type DocumentSession } from "@formd/client";
import { type CommentInboxItem } from "@formd/shared";
import {
  markdownFilename,
  type DocumentMeta,
  type DocumentRole,
  type PresenceUser,
  type RelativeSelection,
} from "@formd/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import type { MarkdownEditorHandle } from "./MarkdownEditor";

export const statusLabels = {
  connecting: "正在连接",
  connected: "实时同步已连接",
  offline: "离线 · 等待重连",
  deleted: "文档已被删除",
  error: "同步失败 · 请备份内容",
};

export function useDocumentEditor({
  client,
  documentId,
  doc,
  onDocumentUpdated,
  reportError,
}: {
  client: FormdApi;
  documentId: string;
  doc: DocumentMeta | undefined;
  onDocumentUpdated: (doc: DocumentMeta) => void;
  reportError: (message: string) => void;
}) {
  const [documentSize, setDocumentSize] = useState({ length: 0, lines: 1 });
  const [title, setTitle] = useState("");
  const [status, setStatus] = useState<keyof typeof statusLabels>("connecting");
  const [sessionRole, setSessionRole] = useState<DocumentRole | null>(null);
  const sessionRef = useRef<DocumentSession | null>(null);
  const [activeSession, setActiveSession] = useState<DocumentSession | null>(null);
  const documentSession = activeSession?.id === documentId ? activeSession : null;
  const [commentPanel, setCommentPanel] = useState<{
    documentId: string;
    draft: RelativeSelection | null;
  } | null>(null);
  const [commentTarget, setCommentTarget] = useState<CommentInboxItem | null>(null);
  const pendingCommentTarget = useRef<CommentInboxItem | null>(null);
  const commentsOpen = commentPanel?.documentId === documentId;
  const commentDraft = commentsOpen ? commentPanel.draft : null;

  function setCommentDraft(draft: RelativeSelection | null) {
    setCommentPanel({ documentId, draft });
  }

  function openInboxComment(item: CommentInboxItem) {
    setCommentPanel({ documentId: item.documentId, draft: null });
    setCommentTarget(item);
    pendingCommentTarget.current = item;
  }

  function clearCommentTarget() {
    setCommentTarget(null);
    pendingCommentTarget.current = null;
  }

  const editorRef = useRef<MarkdownEditorHandle>(null);
  const titleDirty = useRef(false);
  const titleVersion = useRef(0);
  useEffect(() => {
    if (
      !commentTarget ||
      commentTarget.documentId !== documentSession?.id ||
      status !== "connected" ||
      documentSession.status !== "connected"
    )
      return;
    const frame = requestAnimationFrame(() => {
      if (pendingCommentTarget.current !== commentTarget) return;
      pendingCommentTarget.current = null;

      if (commentTarget.anchor) {
        editorRef.current?.locateComment(commentTarget.anchor);
      }
    });

    return () => cancelAnimationFrame(frame);
  }, [commentTarget, documentSession, status]);
  useEffect(() => {
    if (!documentId) return;
    titleDirty.current = false;
    const active = client.connect(documentId);
    sessionRef.current = active;
    // oxlint-disable-next-line react/set-state-in-effect -- syncs external document session lifecycle
    setActiveSession(active);

    const update = () => {
      setStatus(active.status);
      setSessionRole(active.role);
    };

    update();
    const unsubscribe = active.subscribe(update);

    return () => {
      unsubscribe();
      active.destroy();
      sessionRef.current = null;
    };
  }, [client, documentId]);
  useEffect(() => {
    if (!titleDirty.current) setTitle(doc?.title || "");
  }, [doc?.title, documentId]);

  async function saveTitle() {
    if (!titleDirty.current || !doc) return;
    const id = doc.id;
    const version = titleVersion.current;

    try {
      const updated = await client.documents.rename(id, title);
      onDocumentUpdated(updated);

      if (location.hash.slice(1) === id && titleVersion.current === version) {
        titleDirty.current = false;
        setTitle(updated.title);
      }
    } catch (e) {
      reportError(String(e));
    }
  }

  const addComment = useCallback(
    (draft: RelativeSelection) => setCommentPanel({ documentId, draft }),
    [documentId],
  );

  async function downloadMarkdown(target: DocumentMeta) {
    try {
      const active = documentSession?.id === target.id ? documentSession : null;
      const local = active && (active.status === "connected" || active.status === "offline");
      const content = local
        ? active.text.toString()
        : (await client.documents.readContent(target.id)).content;
      const url = URL.createObjectURL(new Blob([content], { type: "text/markdown;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = markdownFilename(local ? title : target.title);
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      reportError(String(error));
    }
  }

  const role: DocumentRole = sessionRole ?? doc?.role ?? "owner";
  const isReadOnly = role === "viewer";
  const editable = !!doc && !isReadOnly && (status === "connected" || status === "offline");

  return {
    documentSession,
    editorRef,
    status,
    role,
    isReadOnly,
    editable,
    title,
    saveTitle,
    editTitle: (value: string) => {
      titleDirty.current = true;
      titleVersion.current++;
      setTitle(value);
    },
    documentSize,
    setDocumentSize,
    commentsOpen,
    commentDraft,
    setCommentDraft,
    closeComments: () => setCommentPanel(null),
    addComment,
    downloadMarkdown,
    openInboxComment,
    clearCommentTarget,
    activeThreadId: commentTarget?.documentId === documentId ? commentTarget.threadId : undefined,
    updatePresence: (user: PresenceUser) => sessionRef.current?.setUser(user),
  };
}
