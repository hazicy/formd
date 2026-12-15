import { type FormdApi } from '@formd/client';
import { AnimatePresence, m } from 'motion/react';
import { Button, Input } from '../../ui';
import { panelTransition } from '../../ui/motion';
import { type DocumentMeta, type PresenceUser } from '@formd/shared';
import {
  BookOpen,
  ChevronRight,
  History,
  Menu,
  MessageSquare,
  Plus,
  Share2,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { CommentsPanel } from '../comments/CommentsPanel';
import { PresencePanel } from '../presence/PresencePanel';
import { ShareDialog } from '../sharing/ShareDialog';
import sharingStyles from '../sharing/sharing.module.css';
import { VersionsPanel } from '../versions/VersionsPanel';
import styles from '../workspace/workspace.module.css';
import { MarkdownEditor } from './MarkdownEditor';
import { statusLabels, type useDocumentEditor } from './useDocumentEditor';

export function DocumentEditor({
  client,
  editor,
  documentId,
  doc,
  folderTrail,
  onSelectFolder,
  user,
  loading,
  busy,
  onUserChange,
  onOpenSidebar,
  onCloseDocument,
  onCreateDocument,
  onDocumentUpdated,
  notify,
  children,
}: {
  client: FormdApi;
  editor: ReturnType<typeof useDocumentEditor>;
  documentId: string;
  doc: DocumentMeta | undefined;
  folderTrail: Array<{ id: string; name: string }>;
  onSelectFolder: (folderId: string) => void;
  user: PresenceUser;
  loading: boolean;
  busy: boolean;
  onUserChange: (profile: PresenceUser) => void;
  onOpenSidebar: () => void;
  onCloseDocument: () => void;
  onCreateDocument: () => void;
  onDocumentUpdated: (doc: DocumentMeta) => void;
  notify: (message: string) => void;
  children: ReactNode;
}) {
  const {
    documentSession,
    editorRef,
    status,
    role,
    isReadOnly,
    editable,
    title,
    saveTitle,
    editTitle,
    documentSize,
    setDocumentSize,
    commentsOpen,
    commentDraft,
    setCommentDraft,
    closeComments,
    addComment,
    activeThreadId,
  } = editor;
  const [shareOpen, setShareOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);

  function toggleComments() {
    if (commentsOpen) closeComments();
    else {
      setVersionsOpen(false);
      setCommentDraft(null);
    }
  }

  function toggleVersions() {
    setVersionsOpen((open) => {
      const next = !open;
      if (next && commentsOpen) closeComments();

      return next;
    });
  }

  function openShareDialog() {
    setShareOpen(true);
  }

  return (
    <>
      <header className={styles.topbar}>
        <nav className={styles.breadcrumb} aria-label="文档路径">
          <Button
            className={styles['mobile-menu']}
            aria-label="打开侧栏"
            onClick={onOpenSidebar}
          >
            <Menu size={18} />
          </Button>
          <Button className={styles['breadcrumb-item']} onClick={onCloseDocument}>
            文档库
          </Button>
          {folderTrail.map((folder) => (
            <span key={folder.id} className={styles['breadcrumb-segment']}>
              <ChevronRight size={13} className={styles['breadcrumb-sep']} aria-hidden="true" />
              <Button
                className={styles['breadcrumb-item']}
                title={folder.name}
                onClick={() => onSelectFolder(folder.id)}
              >
                {folder.name}
              </Button>
            </span>
          ))}
          {doc?.title && (
            <span className={styles['breadcrumb-segment']}>
              <ChevronRight size={13} className={styles['breadcrumb-sep']} aria-hidden="true" />
              <strong className={styles['breadcrumb-current']} title={doc.title}>
                {doc.title}
              </strong>
            </span>
          )}
        </nav>
        <div className={styles.actions}>
          {doc && documentSession && (
            <PresencePanel
              key={documentId}
              session={documentSession}
              user={user}
              onUserChange={onUserChange}
            />
          )}
          {doc && (
            <>
              <span
                className={styles.status}
                role="img"
                aria-label={statusLabels[status]}
              >
                <span
                  className={`${styles.dot} ${status !== 'connected' ? styles.offline : ''}`}
                />
                <span
                  className={styles['status-tooltip']}
                  aria-hidden="true"
                >
                  {statusLabels[status]}
                </span>
              </span>
              <span
                className={styles['toolbar-divider']}
                aria-hidden="true"
              />
              <Button
                aria-label="评论"
                className={styles['icon-action']}
                title="查看评论"
                aria-pressed={commentsOpen}
                onClick={toggleComments}
              >
                <MessageSquare size={16} />
              </Button>
              <Button
                aria-label="历史版本"
                className={styles['icon-action']}
                title="查看历史版本"
                aria-pressed={versionsOpen}
                onClick={toggleVersions}
              >
                <History size={16} />
              </Button>
              <Button
                aria-label="分享文档"
                className={styles.primary}
                onClick={openShareDialog}
              >
                <Share2 size={14} />
                <span className={styles.label}>分享文档</span>
              </Button>
            </>
          )}
        </div>
      </header>
      {children}
      {doc ? (
        <>
          {isReadOnly && (
            <div
              className={sharingStyles.readOnlyBanner}
              role="status"
            >
              当前为只读权限，无法修改标题或正文。
            </div>
          )}
          {(status === 'deleted' ||
            status === 'error' ||
            status === 'offline') && (
            <div
              className={styles.error}
              role="status"
            >
              {statusLabels[status]}
              {status === 'offline'
                ? '；当前修改仅保留在内存，请保持页面打开或导出备份。'
                : '，可导出当前内容备份。'}
            </div>
          )}
          <div className={styles['editor-area']}>
            <div className={styles['editor-column']}>
              <div className={styles['document-heading']}>
                <Input
                  className={styles.title}
                  aria-label="文档标题"
                  placeholder="无标题文档"
                  maxLength={160}
                  value={title}
                  readOnly={isReadOnly}
                  onChange={(event) => {
                    if (!isReadOnly) editTitle(event.target.value);
                  }}
                  onBlur={() => {
                    if (!isReadOnly) void saveTitle();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (!isReadOnly) void saveTitle();
                      editorRef.current?.focus();
                    }
                  }}
                />
              </div>
              {documentSession && (
                <MarkdownEditor
                  key={documentId}
                  ref={editorRef}
                  session={documentSession}
                  readOnly={!editable}
                  onDocumentSizeChange={setDocumentSize}
                  onComment={addComment}
                />
              )}
              <footer className={styles.bottom}>
                <span>
                  Markdown
                  <span className={styles['document-count']}>
                    {documentSize.length.toLocaleString()} 字符 ·{' '}
                    {documentSize.lines} 行
                  </span>
                </span>
              </footer>
            </div>
            <AnimatePresence mode="wait">
              {documentSession && commentsOpen && (
                <m.div
                  key={`comments-island-${documentId}`}
                  className={styles['side-island']}
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 16 }}
                  transition={panelTransition}
                >
                  <CommentsPanel
                    key={`comments-${documentId}`}
                    session={documentSession}
                    editable={editable}
                    draft={commentDraft}
                    activeThreadId={activeThreadId}
                    onDraftChange={setCommentDraft}
                    onClose={closeComments}
                    onLocate={(anchor) =>
                      editorRef.current?.locateComment(anchor)
                    }
                  />
                </m.div>
              )}
              {versionsOpen && (
                <m.div
                  key={`versions-island-${documentId}`}
                  className={styles['side-island']}
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 16 }}
                  transition={panelTransition}
                >
                  <VersionsPanel
                    key={`versions-${documentId}`}
                    client={client}
                    documentId={documentId}
                    role={role}
                    onClose={() => setVersionsOpen(false)}
                    onRestored={onDocumentUpdated}
                    notify={notify}
                  />
                </m.div>
              )}
            </AnimatePresence>
          </div>
        </>
      ) : (
        <div className={styles.empty}>
          <BookOpen size={42} />
          <h2>{loading ? '正在打开工作空间…' : '未找到文档'}</h2>
          <p>文档不存在或已被删除，请选择其他文档。</p>
          <Button
            className={styles.primary}
            disabled={busy}
            onClick={onCreateDocument}
          >
            <Plus size={16} />
            新建文档
          </Button>
        </div>
      )}
      {shareOpen && doc && (
        <ShareDialog
          client={client}
          documentId={documentId}
          role={role}
          onClose={() => setShareOpen(false)}
          notify={notify}
        />
      )}
    </>
  );
}
