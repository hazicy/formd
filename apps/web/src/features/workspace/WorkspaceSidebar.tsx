import { Button, Input } from "../../ui";
import { type Folder, type DocumentMeta, type PresenceUser } from "@formd/shared";
import {
  SquarePen,
  FileText,
  House,
  Inbox,
  KeyRound,
  PanelLeftClose,
  Search,
  Server,
} from "lucide-react";
import { formatBackendHost } from "../../lib/backend";
import { EntryMenu, FolderTree, type EntryCommand } from "../library/LibraryControls";
import { useState } from "react";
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
  activeDocumentId,
  workspacePage,
  onClose,
  onToggle,
  onCreate,
  onHome,
  onInbox,
  onChooseFolder,
  onOpenDocument,
  onManage,
  onDownload,
  onOpenTokens,
  serverUrl,
  onOpenServer,
}: {
  open: boolean;
  collapsed: boolean;
  recent: string[];
  user: PresenceUser;
  folders: Folder[];
  docs: DocumentMeta[];
  busy: boolean;
  currentFolderId: string | null;
  activeDocumentId: string;
  workspacePage: "inbox" | null;
  onClose: () => void;
  onToggle: () => void;
  onCreate: () => void;
  onHome: () => void;
  onInbox: () => void;
  onChooseFolder: (id: string) => void;
  onOpenDocument: (id: string) => void;
  onManage: (entry: Folder | DocumentMeta, command: EntryCommand) => void;
  onDownload: (doc: DocumentMeta) => void;
  onOpenTokens: () => void;
  serverUrl: string;
  onOpenServer: () => void;
}) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLowerCase();
  const searchingSidebar = Boolean(normalizedQuery);
  const searchResults = searchingSidebar
    ? docs.filter((entry) => entry.title.toLowerCase().includes(normalizedQuery))
    : [];
  const documentsById = new Map(docs.map((doc) => [doc.id, doc]));

  return (
    <>
      {open && <div className={styles["sidebar-backdrop"]} onClick={onClose} aria-hidden="true" />}
      <aside
        className={styles.sidebar}
        data-open={open}
        data-collapsed={collapsed}
        aria-label="工作空间侧栏"
      >
        <div className={styles.brand}>
          <img
            src={`${import.meta.env.BASE_URL}formd.svg`}
            className={styles["brand-mark"]}
            alt=""
            width={28}
            height={28}
          />
          <span>Formd</span>
          <Button
            className={styles["icon-action"]}
            aria-label="搜索全部文档"
            aria-expanded={searchOpen}
            onClick={() => {
              setSearchOpen(!searchOpen);
              if (searchOpen) setQuery("");
            }}
          >
            <Search size={16} />
          </Button>
          <Button className={styles["icon-action"]} aria-label="关闭侧栏" onClick={onToggle}>
            <PanelLeftClose size={16} />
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
        <Button className={`${styles.doc} ${styles["sidebar-create"]}`} disabled={busy} onClick={onCreate}>
          <SquarePen size={15} /> 新建文档
        </Button>
        <nav className={styles["sidebar-nav"]} aria-label="文档库导航">
          <Button
            className={`${styles.doc} ${!activeDocumentId && !workspacePage && !currentFolderId ? styles.active : ""}`}
            aria-current={
              !activeDocumentId && !workspacePage && !currentFolderId ? "page" : undefined
            }
            onClick={() => {
              setQuery("");
              onHome();
            }}
          >
            <House size={16} /> 首页
          </Button>
          <Button
            className={`${styles.doc} ${workspacePage === "inbox" && !activeDocumentId ? styles.active : ""}`}
            aria-current={workspacePage === "inbox" && !activeDocumentId ? "page" : undefined}
            onClick={onInbox}
          >
            <Inbox size={16} /> 待我处理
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
          {!searchingSidebar && <div className={styles["section-label"]}>文件与文件夹</div>}
          <FolderTree
            folders={folders}
            docs={docs}
            selected={currentFolderId}
            activeDocument={activeDocumentId}
            hidden={searchingSidebar}
            busy={busy}
            onManage={onManage}
            onDownload={(entry) => void onDownload(entry)}
            onOpen={onOpenDocument}
            onChoose={onChooseFolder}
          />
          {!searchingSidebar && !folders.length && !docs.length && (
            <p className={styles["sidebar-empty"]}>暂无文件</p>
          )}
          {!searchingSidebar && (
            <nav aria-label="最近访问">
              <div className={styles["section-label"]}>最近访问</div>
              {recent.map((id) => {
                const doc = documentsById.get(id);

                return (
                  doc && (
                    <Button
                      key={id}
                      className={`${styles.doc} ${styles["recent-item"]}`}
                      aria-current={activeDocumentId === id ? "page" : undefined}
                      onClick={() => onOpenDocument(id)}
                    >
                      <FileText size={14} />
                      <span>{doc.title}</span>
                    </Button>
                  )
                );
              })}
              {!recent.some((id) => documentsById.has(id)) && (
                <p className={styles["sidebar-empty"]}>暂无访问记录</p>
              )}
            </nav>
          )}
        </div>
        <div className={styles["sidebar-profile"]}>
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
          <Button
            className={styles["icon-action"]}
            aria-label="服务器设置"
            title={`服务器：${formatBackendHost(serverUrl)}（点击切换）`}
            onClick={onOpenServer}
          >
            <Server size={15} />
          </Button>
          <Button
            className={styles["icon-action"]}
            aria-label="Agent 令牌"
            title="Agent 令牌与 MCP 配置"
            onClick={onOpenTokens}
          >
            <KeyRound size={15} />
          </Button>
        </div>
      </aside>
    </>
  );
}
