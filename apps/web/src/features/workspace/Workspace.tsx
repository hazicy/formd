import { AnimatePresence, m } from "motion/react";
import { Button } from "../../ui";
import { islandSpring } from "../../ui/motion";
import { FormdApi } from "@formd/client";
import { type CommentInboxItem } from "@formd/shared";
import { toPresenceUser, type PresenceUser } from "@formd/shared";
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { CommentInbox } from "../comments/CommentInbox";
import { DocumentEditor } from "../editor/DocumentEditor";
import { useDocumentEditor } from "../editor/useDocumentEditor";
import { DocumentLibrary, LibraryHeader } from "../library/DocumentLibrary";
import { ActionDialog } from "../library/LibraryControls";
import { useDocumentLibrary } from "../library/useDocumentLibrary";
import { useBackend } from "../../lib/backend";
import { createIndexedDbPersistence } from "../../lib/persistence";
import { SettingsDialog } from "../settings/SettingsDialog";
import { AgentTokensDialog } from "../tokens/AgentTokensDialog";
import { WorkspaceSidebar } from "./WorkspaceSidebar";
import styles from "./workspace.module.css";

type WorkspacePage = "inbox";

function readDocumentId() {
  return location.hash.slice(1);
}

export function Workspace() {
  const { url, authClient } = useBackend();
  const client = useMemo(
    () =>
      new FormdApi(url, {
        credentials: "include",
        persistence: createIndexedDbPersistence(),
      }),
    [url],
  );
  const { data: session } = authClient.useSession();
  const sessionProfile = useMemo(() => {
    const u = session?.user as
      | { id: string; name: string; avatarColor?: string | null }
      | undefined;
    if (!u) return null;

    return toPresenceUser(u, "web");
  }, [session?.user]);
  const [profileOverride, setProfileOverride] = useState<PresenceUser | null>(null);
  const user = profileOverride ?? sessionProfile!;
  useLayoutEffect(() => {
    // oxlint-disable-next-line react/immutability -- FormdApi holds mutable session user state
    client.user = user;
  }, [client, user]);
  const [documentId, setDocumentId] = useState(readDocumentId);
  const [workspacePage, setWorkspacePage] = useState<WorkspacePage | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [tokensOpen, setTokensOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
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
    window.addEventListener("hashchange", syncDocumentId);

    return () => window.removeEventListener("hashchange", syncDocumentId);
  }, []);
  useEffect(() => {
    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "\\") {
        event.preventDefault();

        if (window.matchMedia("(max-width: 700px)").matches) {
          setSidebarOpen((prev) => !prev);
        } else {
          setSidebarCollapsed((prev) => !prev);
        }
      }
    };

    window.addEventListener("keydown", handleGlobalKeyDown);

    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2500);

    return () => window.clearTimeout(timer);
  }, [toast]);

  function openDocument(id: string) {
    setWorkspacePage(null);
    editor.clearCommentTarget();
    if (id) location.hash = id;
    else if (location.hash) history.pushState(null, "", location.pathname + location.search);
    setDocumentId(id);
    setSidebarOpen(false);
  }

  function openPage(page: WorkspacePage) {
    openDocument("");
    setWorkspacePage(page);
  }

  function openInboxItem(item: CommentInboxItem) {
    openDocument(item.documentId);
    editor.openInboxComment(item);
  }

  function updateProfile(profile: PresenceUser) {
    setProfileOverride(profile);
    editor.updatePresence(profile);
    // oxlint-disable-next-line react/immutability -- FormdApi holds mutable session user state
    client.user = profile;
    void authClient.updateUser({
      name: profile.name,
      avatarColor: profile.color,
    } as { name: string });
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
          if (window.matchMedia("(max-width: 700px)").matches) setSidebarOpen(false);
          else setSidebarCollapsed(true);
        }}
        onCreate={library.createDocument}
        onCreateFolderInline={library.createFolderInline}
        onCreateDocumentInline={library.createDocumentInline}
        onRenameEntry={library.renameEntry}
        onMoveEntry={library.moveEntry}
        user={user}
        folders={library.folders}
        docs={library.docs}
        busy={library.busy}
        currentFolderId={library.currentFolderId}
        currentView={library.view}
        activeDocumentId={documentId}
        workspacePage={workspacePage}
        onClose={() => setSidebarOpen(false)}
        onChooseView={(nextView) => {
          setQuery("");
          library.chooseFolder(null);
          library.setView(nextView);
          openDocument("");
        }}
        onInbox={() => openPage("inbox")}
        onChooseFolder={(id) => {
          library.chooseFolder(id);
          if (documentId || workspacePage) openDocument("");
          else setSidebarOpen(false);
        }}
        onOpenDocument={openDocument}
        onManage={library.manageEntry}
        onDownload={editor.downloadMarkdown}
        onOpenSettings={() => setSettingsOpen(true)}
      />
      <main className={styles.main}>
        {documentId ? (
          <DocumentEditor
            client={client}
            editor={editor}
            documentId={documentId}
            doc={selectedDocument}
            folderTrail={(() => {
              const trail: Array<{ id: string; name: string }> = [];
              const byId = new Map(library.folders.map((folder) => [folder.id, folder]));
              const seen = new Set<string>();
              let currentId = selectedDocument?.folderId ?? null;
              while (currentId && !seen.has(currentId)) {
                seen.add(currentId);
                const folder = byId.get(currentId);
                if (!folder) break;
                trail.unshift({ id: folder.id, name: folder.name });
                currentId = folder.parentId ?? null;
              }
              return trail;
            })()}
            onSelectFolder={(id) => {
              library.chooseFolder(id);
              openDocument("");
            }}
            user={user}
            loading={library.loading}
            busy={library.busy}
            onUserChange={updateProfile}
            onOpenSidebar={openSidebar}
            onCloseDocument={() => {
              library.chooseFolder(null);
              openDocument("");
            }}
            onCreateDocument={library.createDocument}
            onDocumentUpdated={library.updateDocument}
            notify={setToast}
          >
            {errorNotice}
          </DocumentEditor>
        ) : workspacePage === "inbox" ? (
          <>
            <LibraryHeader title="待我处理" onOpenSidebar={openSidebar} />
            {errorNotice}
            <CommentInbox key={user.name} client={client} name={user.name} onOpen={openInboxItem} />
          </>
        ) : (
          <DocumentLibrary
            library={library}
            userName={user.name}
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
      {library.action && <ActionDialog action={library.action} close={library.dismissAction} />}
      <AnimatePresence>
        {toast && (
          <m.div
            key="workspace-toast"
            className={styles.toast}
            role="status"
            initial={{ opacity: 0, y: 12, x: "-50%", scale: 0.96 }}
            animate={{ opacity: 1, y: 0, x: "-50%", scale: 1 }}
            exit={{ opacity: 0, y: 8, x: "-50%", scale: 0.96 }}
            transition={islandSpring}
          >
            {toast}
          </m.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {settingsOpen && (
          <SettingsDialog
            key="settings-dialog"
            user={user}
            onUpdateProfile={updateProfile}
            onOpenTokens={() => setTokensOpen(true)}
            onClose={() => setSettingsOpen(false)}
            notify={setToast}
          />
        )}
      </AnimatePresence>
      {tokensOpen && (
        <AgentTokensDialog client={client} onClose={() => setTokensOpen(false)} notify={setToast} />
      )}
    </div>
  );
}
