import { Button } from '../../ui';
import { FormdApi, type CommentInboxItem } from '@formd/client';
import { type PresenceUser } from '@formd/shared';
import { useEffect, useState } from 'react';
import { CommentInbox } from '../comments/CommentInbox';
import { DocumentEditor } from '../editor/DocumentEditor';
import { useDocumentEditor } from '../editor/useDocumentEditor';
import { DocumentLibrary, LibraryHeader } from '../library/DocumentLibrary';
import { ActionDialog } from '../library/LibraryControls';
import { useDocumentLibrary } from '../library/useDocumentLibrary';
import { API_BASE_URL } from '../auth/authClient';
import { loadProfile, saveProfile } from '../presence/profile';
import { WorkspaceSidebar } from './WorkspaceSidebar';
import styles from './workspace.module.css';

const initialProfile = loadProfile();
const client = new FormdApi(API_BASE_URL, {
  user: initialProfile,
  credentials: 'include',
});

type WorkspacePage = 'inbox' | 'plugins';

function readDocumentId() {
  return location.hash.slice(1);
}

export function Workspace() {
  const [user, setUser] = useState(initialProfile);
  const [documentId, setDocumentId] = useState(readDocumentId);
  const [workspacePage, setWorkspacePage] = useState<WorkspacePage | null>(
    null,
  );
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const library = useDocumentLibrary({
    client,
    documentId,
    openDocument,
    reportError: setError,
    notify: setToast,
  });
  const { selectedDocument } = library;
  const editor = useDocumentEditor({
    client,
    documentId,
    doc: selectedDocument,
    onDocumentUpdated: library.updateDocument,
    reportError: setError,
  });

  useEffect(() => {
    const syncDocumentId = () => setDocumentId(readDocumentId());
    window.addEventListener('hashchange', syncDocumentId);
    return () => window.removeEventListener('hashchange', syncDocumentId);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 2500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function openDocument(id: string) {
    setWorkspacePage(null);
    editor.clearCommentTarget();
    if (id) location.hash = id;
    else if (location.hash)
      history.pushState(null, '', location.pathname + location.search);
    setDocumentId(id);
    setSidebarOpen(false);
  }

  function openPage(page: WorkspacePage) {
    openDocument('');
    setWorkspacePage(page);
  }

  function openInboxItem(item: CommentInboxItem) {
    openDocument(item.documentId);
    editor.openInboxComment(item);
  }

  function updateProfile(profile: PresenceUser) {
    setUser(profile);
    editor.updatePresence(profile);
    client.user = profile;
    saveProfile(profile);
  }

  const openSidebar = () => {
    setSidebarCollapsed(false);
    setSidebarOpen(true);
  };
  const errorNotice = error && (
    <div className={styles.error} role="alert">
      <span>{error}</span>
      <Button onClick={() => void library.refresh()}>重试</Button>
    </div>
  );

  return (
    <div className={styles.app} data-sidebar-collapsed={sidebarCollapsed}>
      <WorkspaceSidebar
        open={sidebarOpen}
        collapsed={sidebarCollapsed}
        recent={library.recent}
        onToggle={() => {
          if (window.matchMedia('(max-width: 700px)').matches)
            setSidebarOpen(false);
          else setSidebarCollapsed(true);
        }}
        onCreate={library.createDocument}
        user={user}
        folders={library.folders}
        docs={library.docs}
        busy={library.busy}
        currentFolderId={library.currentFolderId}
        activeDocumentId={documentId}
        workspacePage={workspacePage}
        onClose={() => setSidebarOpen(false)}
        onHome={() => {
          setQuery('');
          library.chooseFolder(null);
          library.setView('all');
          openDocument('');
        }}
        onInbox={() => openPage('inbox')}
        onPlugins={() => openPage('plugins')}
        onChooseFolder={(id) => {
          library.chooseFolder(id);
          if (documentId || workspacePage) openDocument('');
          else setSidebarOpen(false);
        }}
        onOpenDocument={openDocument}
        onManage={library.manageEntry}
        onDownload={editor.downloadMarkdown}
      />
      <main className={styles.main}>
        {documentId ? (
          <DocumentEditor
            editor={editor}
            documentId={documentId}
            doc={selectedDocument}
            folderBreadcrumb={
              selectedDocument?.folderId
                ? library.folderPath(selectedDocument.folderId)
                : null
            }
            user={user}
            loading={library.loading}
            busy={library.busy}
            onUserChange={updateProfile}
            onOpenSidebar={openSidebar}
            onCloseDocument={() => openDocument('')}
            onCreateDocument={library.createDocument}
            notify={setToast}
            reportError={setError}
          >
            {errorNotice}
          </DocumentEditor>
        ) : workspacePage ? (
          <>
            <LibraryHeader
              title={workspacePage === 'inbox' ? '待我处理' : '插件'}
              onOpenSidebar={openSidebar}
            />
            {errorNotice}
            {workspacePage === 'inbox' ? (
              <CommentInbox
                key={user.name}
                client={client}
                name={user.name}
                onOpen={openInboxItem}
              />
            ) : (
              <section
                className={styles['document-list']}
                aria-label="插件列表"
              >
                <p className={styles.empty}>暂无可用插件。</p>
              </section>
            )}
          </>
        ) : (
          <DocumentLibrary
            library={library}
            query={query}
            onQueryChange={setQuery}
            onOpenSidebar={openSidebar}
            onOpenDocument={openDocument}
            onDownload={editor.downloadMarkdown}
          >
            {errorNotice}
          </DocumentLibrary>
        )}
      </main>
      {library.action && (
        <ActionDialog action={library.action} close={library.dismissAction} />
      )}
      {toast && (
        <div className={styles.toast} role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
