import { Button, Input } from "../../ui";
import { type Folder, type DocumentMeta, type PresenceUser } from "@formd/shared";
import {
  ChevronDown,
  ChevronRight,
  Clock,
  FilePlus2,
  FileText,
  FolderPlus,
  Inbox,
  PanelLeftClose,
  Pin,
  Search,
  Settings,
  SquarePen,
  Star,
} from "lucide-react";
import {
  EntryMenu,
  FolderTree,
  type EntryCommand,
  type InlineCreateState,
} from "../library/LibraryControls";
import type { DocumentView } from "../library/useDocumentLibrary";
import { useEffect, useState } from "react";
import styles from "./workspace.module.css";

export function WorkspaceSidebar({
  open,
  collapsed,
  recent,
  user,
  folders,
  docs,
  busy,
  currentFolderId,
  currentView,
  activeDocumentId,
  workspacePage,
  onClose,
  onToggle,
  onCreate,
  onCreateFolderInline,
  onCreateDocumentInline,
  onRenameEntry,
  onMoveEntry,
  onChooseView,
  onInbox,
  onOpenDocument,
  onManage,
  onDownload,
  onOpenSettings,
}: {
  open: boolean;
  collapsed: boolean;
  recent: string[];
  user: PresenceUser;
  folders: Folder[];
  docs: DocumentMeta[];
  busy: boolean;
  currentFolderId: string | null;
  currentView: DocumentView;
  activeDocumentId: string;
  workspacePage: "inbox" | null;
  onClose: () => void;
  onToggle: () => void;
  onCreate: () => void;
  onCreateFolderInline: (name: string, parentId: string | null) => void;
  onCreateDocumentInline: (title: string, folderId: string | null) => void;
  onRenameEntry: (entry: Folder | DocumentMeta, name: string) => void;
  onMoveEntry: (entry: Folder | DocumentMeta, targetFolderId: string | null) => void;
  onChooseView: (view: DocumentView) => void;
  onInbox: () => void;
  onOpenDocument: (id: string) => void;
  onManage: (entry: Folder | DocumentMeta, command: EntryCommand) => void;
  onDownload: (doc: DocumentMeta) => void;
  onOpenSettings: () => void;
}) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [libraryExpanded, setLibraryExpanded] = useState(true);
  const [focusedFolderId, setFocusedFolderId] = useState<string | null>(currentFolderId);
  const [inlineCreate, setInlineCreate] = useState<InlineCreateState>(null);
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLowerCase();
  const searchingSidebar = Boolean(normalizedQuery);
  const searchResults = searchingSidebar
    ? docs.filter((entry) => entry.title.toLowerCase().includes(normalizedQuery))
    : [];
  const inLibrary = !activeDocumentId && !workspacePage && !currentFolderId;
  const docIds = new Set(docs.map((doc) => doc.id));
  const recentCount = recent.filter((id) => docIds.has(id)).length;
  const favoritesCount = docs.filter((doc) => doc.isFavorited).length;
  const pinnedDocs = docs.filter((doc) => doc.isPinned);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  return (
    <>
      {open && <div className={styles["sidebar-backdrop"]} onClick={onClose} aria-hidden="true" />}
      <aside
        className={styles.sidebar}
        data-open={open}
        data-collapsed={collapsed}
        aria-label="工作空间侧栏"
      >
        <div className={styles["sidebar-toolbar"]}>
          <Button
            className={styles["icon-action"]}
            aria-label="收起侧栏"
            title="收起侧栏 (⌘\)"
            onClick={onToggle}
          >
            <PanelLeftClose size={16} aria-hidden="true" />
          </Button>
          <Button
            className={styles["icon-action"]}
            aria-label="搜索全部文档"
            title="搜索全部文档"
            aria-expanded={searchOpen}
            onClick={() => {
              setSearchOpen(!searchOpen);
              if (searchOpen) setQuery("");
            }}
          >
            <Search size={16} />
          </Button>
        </div>
        {searchOpen && (
          <div className={styles.search} role="search" aria-label="文档库">
            <Search size={15} aria-hidden="true" />
            <Input
              autoFocus
              type="search"
              aria-label="全局搜索文档"
              placeholder="搜索全部文档…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
        )}
        <Button
          className={`${styles.doc} ${styles["sidebar-create"]}`}
          disabled={busy}
          onClick={onCreate}
        >
          <SquarePen size={15} /> 新建文档
        </Button>
        <nav className={styles["sidebar-nav"]} aria-label="文档库导航">
          <Button
            className={`${styles.doc} ${inLibrary && currentView === "all" ? styles.active : ""}`}
            aria-current={inLibrary && currentView === "all" ? "page" : undefined}
            onClick={() => {
              setQuery("");
              onChooseView("all");
            }}
          >
            <FileText size={15} />
            <span>全部文档</span>
            {docs.length > 0 && <span className={styles["nav-count"]}>{docs.length}</span>}
          </Button>
          <Button
            className={`${styles.doc} ${inLibrary && currentView === "recent" ? styles.active : ""}`}
            aria-current={inLibrary && currentView === "recent" ? "page" : undefined}
            onClick={() => {
              setQuery("");
              onChooseView("recent");
            }}
          >
            <Clock size={15} />
            <span>最近访问</span>
            {recentCount > 0 && <span className={styles["nav-count"]}>{recentCount}</span>}
          </Button>
          <Button
            className={`${styles.doc} ${inLibrary && currentView === "favorites" ? styles.active : ""}`}
            aria-current={inLibrary && currentView === "favorites" ? "page" : undefined}
            onClick={() => {
              setQuery("");
              onChooseView("favorites");
            }}
          >
            <Star size={15} />
            <span>收藏</span>
            {favoritesCount > 0 && <span className={styles["nav-count"]}>{favoritesCount}</span>}
          </Button>
          <Button
            className={`${styles.doc} ${workspacePage === "inbox" && !activeDocumentId ? styles.active : ""}`}
            aria-current={workspacePage === "inbox" && !activeDocumentId ? "page" : undefined}
            onClick={onInbox}
          >
            <Inbox size={15} />
            <span>待我处理</span>
          </Button>
        </nav>
        <div className={styles["sidebar-content"]}>
          {searchingSidebar && (
            <>
              <div className={styles["section-label"]}>
                <span>搜索结果</span>
                <span>{searchResults.length}</span>
              </div>
              <nav className={styles.docs} aria-label="搜索结果">
                {searchResults.map((doc) => (
                  <div key={doc.id} className={styles["tree-entry-row"]}>
                    <Button
                      className={`${styles.doc} ${activeDocumentId === doc.id ? styles.active : ""}`}
                      onClick={() => onOpenDocument(doc.id)}
                      aria-current={activeDocumentId === doc.id ? "page" : undefined}
                    >
                      <FileText size={15} />
                      <span>{doc.title}</span>
                    </Button>
                    <EntryMenu
                      name={doc.title}
                      busy={busy}
                      onManage={(command) => onManage(doc, command)}
                      onDownload={() => void onDownload(doc)}
                    />
                  </div>
                ))}
                {!searchResults.length && <p className={styles.empty}>没有匹配的文档</p>}
              </nav>
            </>
          )}
          {!searchingSidebar && pinnedDocs.length > 0 && (
            <nav aria-label="置顶文档">
              <div className={styles["section-label"]}>
                <span>置顶</span>
              </div>
              {pinnedDocs.map((doc) => (
                <Button
                  key={doc.id}
                  className={`${styles.doc} ${styles["recent-item"]}`}
                  aria-current={activeDocumentId === doc.id ? "page" : undefined}
                  onClick={() => onOpenDocument(doc.id)}
                >
                  <Pin size={13} />
                  <span>{doc.title}</span>
                </Button>
              ))}
            </nav>
          )}
          {!searchingSidebar && (
            <div className={styles["section-header"]}>
              <button
                type="button"
                className={styles["section-toggle"]}
                aria-expanded={libraryExpanded}
                onClick={() => setLibraryExpanded((expanded) => !expanded)}
              >
                <span>我的文档库</span>
                {libraryExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              </button>
              <div className={styles["section-actions"]}>
                <Button
                  className={styles["section-add"]}
                  aria-label="新建文档"
                  title="新建文档"
                  disabled={busy}
                  onClick={() => {
                    setLibraryExpanded(true);
                    setInlineCreate({ type: "document", parentId: focusedFolderId });
                  }}
                >
                  <FilePlus2 size={14} />
                </Button>
                <Button
                  className={styles["section-add"]}
                  aria-label="新建文件夹"
                  title="新建文件夹"
                  disabled={busy}
                  onClick={() => {
                    setLibraryExpanded(true);
                    setInlineCreate({ type: "folder", parentId: focusedFolderId });
                  }}
                >
                  <FolderPlus size={14} />
                </Button>
              </div>
            </div>
          )}
          <FolderTree
            folders={folders}
            docs={docs}
            selected={focusedFolderId}
            activeDocument={activeDocumentId}
            hidden={searchingSidebar || !libraryExpanded}
            busy={busy}
            inlineCreate={inlineCreate}
            onCommitCreate={(name) => {
              if (!inlineCreate) return;
              const target = inlineCreate;
              setInlineCreate(null);
              if (target.type === "folder") onCreateFolderInline(name, target.parentId);
              else onCreateDocumentInline(name, target.parentId);
            }}
            onCancelCreate={() => setInlineCreate(null)}
            onRename={onRenameEntry}
            onMove={onMoveEntry}
            onManage={onManage}
            onDownload={(entry) => void onDownload(entry)}
            onOpen={onOpenDocument}
            onChoose={(id) => setFocusedFolderId(id)}
          />
          {!searchingSidebar && libraryExpanded && !folders.length && !docs.length && (
            <p className={styles["sidebar-empty"]}>暂无文档</p>
          )}
        </div>
        <div className={styles["sidebar-footer"]}>
          <Button
            className={styles["sidebar-profile"]}
            aria-label="打开设置"
            onClick={onOpenSettings}
          >
            <span
              className={styles.avatar}
              style={{ backgroundColor: user.color }}
              aria-hidden="true"
            >
              {user.name.slice(0, 1)}
            </span>
            <span className={styles["profile-name"]} title={user.name}>
              {user.name}
            </span>
            <Settings size={14} className={styles["profile-settings-icon"]} aria-hidden="true" />
          </Button>
        </div>
      </aside>
    </>
  );
}
