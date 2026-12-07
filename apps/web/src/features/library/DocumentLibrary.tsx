import { m } from "motion/react";
import { Button, Input } from "../../ui";
import { pillSpring } from "../../ui/motion";
import { type DocumentMeta, type DocumentSearchHit } from "@formd/shared";
import { Clock, FileText, FolderPlus, PanelLeft, Pin, Plus, Search, Star } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { EntryMenu, type EntryCommand } from "./LibraryControls";
import type { DocumentView, useDocumentLibrary } from "./useDocumentLibrary";
import styles from "../workspace/workspace.module.css";

const documentViews = {
  all: { label: "全部文档", empty: "暂无文档", icon: FileText },
  recent: { label: "最近访问", empty: "暂无访问记录", icon: Clock },
  favorites: { label: "收藏", empty: "暂无收藏文档", icon: Star },
} satisfies Record<DocumentView, { label: string; empty: string; icon: typeof FileText }>;

export function LibraryHeader({
  title,
  onOpenSidebar,
  actions,
  children,
}: {
  title: string;
  onOpenSidebar: () => void;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className={styles["list-header"]}>
      <div className={styles["list-title"]}>
        <Button className={styles["mobile-menu"]} aria-label="打开侧栏" onClick={onOpenSidebar}>
          <PanelLeft size={16} />
        </Button>
        <h1>{title}</h1>
        {actions}
      </div>
      {children}
    </header>
  );
}

function DocumentFilters({
  view,
  onChange,
}: {
  view: DocumentView;
  onChange: (view: DocumentView) => void;
}) {
  return (
    <div className={styles["view-filters"]} role="group" aria-label="文档筛选">
      {(Object.keys(documentViews) as DocumentView[]).map((key) => {
        const { icon: Icon, label } = documentViews[key];

        return (
          <Button key={key} aria-pressed={view === key} onClick={() => onChange(key)}>
            {view === key && (
              <m.span
                layoutId="library-view-pill"
                className={styles["view-filter-pill"]}
                transition={pillSpring}
                aria-hidden="true"
              />
            )}
            <Icon size={14} />
            {label}
          </Button>
        );
      })}
    </div>
  );
}

function LibraryToolbar({
  title,
  onOpenSidebar,
  view,
  onViewChange,
  busy,
  onCreateFolder,
  onCreateDocument,
  query,
  onQueryChange,
}: {
  title: string;
  onOpenSidebar: () => void;
  view: DocumentView;
  onViewChange: (view: DocumentView) => void;
  busy: boolean;
  onCreateFolder: () => void;
  onCreateDocument: () => void;
  query: string;
  onQueryChange: (query: string) => void;
}) {
  return (
    <header className={styles["library-header"]}>
      <div className={styles["library-top"]}>
        <Button className={styles["mobile-menu"]} aria-label="打开侧栏" onClick={onOpenSidebar}>
          <PanelLeft size={16} />
        </Button>
        <DocumentFilters view={view} onChange={onViewChange} />
        <div className={styles["library-top-actions"]}>
          <Button
            className={styles["icon-action"]}
            aria-label="新建文件夹"
            title="新建文件夹"
            disabled={busy}
            onClick={onCreateFolder}
          >
            <FolderPlus size={16} />
          </Button>
          <Button
            className={`${styles.primary} ${styles["library-create"]}`}
            aria-label="快速新建文档"
            title="新建文档"
            disabled={busy}
            onClick={onCreateDocument}
          >
            <Plus size={15} />
            <span className={styles.label}>新建文档</span>
          </Button>
        </div>
      </div>
      <div className={styles["library-hero"]}>
        <h1>{title}</h1>
        <div className={styles["library-search"]} role="search" aria-label="当前文档视图">
          <Search size={16} aria-hidden="true" />
          <Input
            aria-label="搜索文档"
            placeholder="搜索文档标题或正文…"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
          />
        </div>
      </div>
    </header>
  );
}

function DocumentTable({
  docs,
  searchHits,
  searching,
  view,
  folderId,
  query,
  loading,
  busy,
  recent,
  folderPath,
  onOpen,
  onPin,
  onFavorite,
  onManage,
  onDownload,
}: {
  docs: DocumentMeta[];
  searchHits: DocumentSearchHit[] | null;
  searching: boolean;
  view: DocumentView;
  folderId: string | null;
  query: string;
  loading: boolean;
  busy: boolean;
  recent: string[];
  folderPath: (id: string) => string;
  onOpen: (id: string) => void;
  onPin: (id: string) => void;
  onFavorite: (id: string) => void;
  onManage: (doc: DocumentMeta, command: EntryCommand) => void;
  onDownload: (doc: DocumentMeta) => void;
}) {
  const recentOrder = new Map(recent.map((id, index) => [id, index]));
  const normalizedQuery = query.trim().toLowerCase();
  const snippetById = new Map<string, string>();
  let visibleDocuments: DocumentMeta[];

  if (normalizedQuery && searchHits !== null) {
    visibleDocuments = searchHits
      .filter((hit) => view !== "recent" || recentOrder.has(hit.document.id))
      .map((hit) => {
        if (hit.matches[0]) snippetById.set(hit.document.id, hit.matches[0].text);

        return hit.document;
      });
  } else {
    visibleDocuments = docs.filter(
      (entry) =>
        entry.title.toLowerCase().includes(normalizedQuery) &&
        (!folderId || entry.folderId === folderId) &&
        (view !== "favorites" || entry.isFavorited) &&
        (view !== "recent" || recentOrder.has(entry.id)),
    );
    if (view === "recent")
      visibleDocuments.sort((a, b) => recentOrder.get(a.id)! - recentOrder.get(b.id)!);
  }

  return (
    <section className={styles["library-results"]} aria-label="工作空间文档">
      <table className={styles["documents-table"]}>
        <thead>
          <tr>
            <th scope="col">标题</th>
            <th scope="col">位置</th>
            <th scope="col">创建时间</th>
            <th scope="col">最近更新</th>
            <th scope="col" aria-label="操作" />
          </tr>
        </thead>
        <tbody>
          {visibleDocuments.map((entry) => (
            <tr
              key={entry.id}
              className={styles["doc-row"]}
              onClick={(event) => {
                if (!(event.target as HTMLElement).closest("button")) onOpen(entry.id);
              }}
            >
              <td>
                <Button className={styles["document-link"]} onClick={() => onOpen(entry.id)}>
                  <FileText size={15} />
                  <span>{entry.title}</span>
                </Button>
                {snippetById.has(entry.id) && (
                  <p className={styles["search-snippet"]}>{snippetById.get(entry.id)}</p>
                )}
              </td>
              <td>{entry.folderId ? folderPath(entry.folderId) : "根目录"}</td>
              <td>
                <time dateTime={entry.createdAt}>
                  {new Date(entry.createdAt).toLocaleDateString("zh-CN")}
                </time>
              </td>
              <td>
                <time dateTime={entry.updatedAt}>
                  {new Date(entry.updatedAt).toLocaleString("zh-CN", {
                    month: "2-digit",
                    day: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </time>
              </td>
              <td>
                <div className={styles["row-actions"]}>
                  <Button
                    className={styles["favorite-action"]}
                    aria-label={`${entry.isPinned ? "取消置顶" : "置顶"} ${entry.title}`}
                    aria-pressed={entry.isPinned}
                    title={entry.isPinned ? "取消置顶" : "置顶"}
                    onClick={() => onPin(entry.id)}
                  >
                    <Pin size={15} />
                  </Button>
                  <Button
                    className={styles["favorite-action"]}
                    aria-label={`${entry.isFavorited ? "取消收藏" : "收藏"} ${entry.title}`}
                    aria-pressed={entry.isFavorited}
                    title={entry.isFavorited ? "取消收藏" : "收藏"}
                    onClick={() => onFavorite(entry.id)}
                  >
                    <Star size={15} />
                  </Button>
                  <EntryMenu
                    name={entry.title}
                    busy={busy}
                    favorite={{
                      active: entry.isFavorited,
                      toggle: () => onFavorite(entry.id),
                    }}
                    onManage={(command) => onManage(entry, command)}
                    onDownload={() => void onDownload(entry)}
                  />
                </div>
              </td>
            </tr>
          ))}
          {!visibleDocuments.length && (
            <tr>
              <td className={styles["list-empty"]} colSpan={5}>
                {loading || searching
                  ? "正在加载文档…"
                  : normalizedQuery
                    ? "没有匹配的文档"
                    : documentViews[view].empty}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}

export function DocumentLibrary({
  library,
  query,
  onQueryChange,
  onOpenSidebar,
  onOpenDocument,
  onDownload,
  children,
}: {
  library: ReturnType<typeof useDocumentLibrary>;
  query: string;
  onQueryChange: (query: string) => void;
  onOpenSidebar: () => void;
  onOpenDocument: (id: string) => void;
  onDownload: (doc: DocumentMeta) => void;
  children: ReactNode;
}) {
  const { searchDocuments } = library;
  const trimmedQuery = query.trim();
  const [searchState, setSearchState] = useState<{
    query: string;
    hits: DocumentSearchHit[];
  } | null>(null);

  useEffect(() => {
    if (!trimmedQuery) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void searchDocuments(trimmedQuery, controller.signal)
        .then((hits) => {
          if (!controller.signal.aborted) {
            setSearchState({ query: trimmedQuery, hits });
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setSearchState({ query: trimmedQuery, hits: [] });
          }
        });
    }, 150);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmedQuery, searchDocuments]);

  const searchHits = trimmedQuery && searchState?.query === trimmedQuery ? searchState.hits : null;
  const searching = Boolean(trimmedQuery) && searchHits === null;

  return (
    <>
      <LibraryToolbar
        title={library.currentFolder?.name ?? "文档库"}
        onOpenSidebar={onOpenSidebar}
        view={library.view}
        onViewChange={library.setView}
        busy={library.busy}
        onCreateFolder={library.createFolder}
        onCreateDocument={library.createDocument}
        query={query}
        onQueryChange={onQueryChange}
      />
      {children}
      <DocumentTable
        docs={library.docs}
        searchHits={searchHits}
        searching={searching}
        query={query}
        view={library.view}
        folderId={library.currentFolderId}
        loading={library.loading}
        busy={library.busy}
        recent={library.recent}
        folderPath={library.folderPath}
        onOpen={onOpenDocument}
        onPin={library.togglePin}
        onFavorite={library.toggleFavorite}
        onManage={library.manageEntry}
        onDownload={onDownload}
      />
    </>
  );
}
