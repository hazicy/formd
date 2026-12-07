import { m } from "motion/react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button, Input } from "../../ui";
import { islandSpring } from "../../ui/motion";
import { type DocumentMeta, type DocumentSearchHit } from "@formd/shared";
import {
  Clock,
  FileText,
  LayoutGrid,
  List,
  PanelLeft,
  Pin,
  Plus,
  Search,
  Star,
  X,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { EntryMenu, type EntryCommand } from "./LibraryControls";
import type { DocumentView, useDocumentLibrary } from "./useDocumentLibrary";
import styles from "../workspace/workspace.module.css";

type LibraryLayout = "grid" | "list";

const cardGlows = [
  "rgb(120 156 224 / 18%)",
  "rgb(126 184 158 / 18%)",
  "rgb(164 146 218 / 18%)",
  "rgb(142 164 196 / 18%)",
  "rgb(218 164 146 / 17%)",
  "rgb(126 176 204 / 18%)",
];

function getCardGlow(id: string) {
  let hash = 0;

  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }

  return cardGlows[hash % cardGlows.length];
}

function getGreeting(name: string) {
  const hour = new Date().getHours();
  const prefix = hour < 6 ? "夜深了" : hour < 12 ? "早上好" : hour < 18 ? "下午好" : "晚上好";

  return name ? `${prefix}，${name}` : prefix;
}

function readStoredLayout(): LibraryLayout {
  try {
    return localStorage.getItem("formd.library.layout") === "list" ? "list" : "grid";
  } catch {
    return "grid";
  }
}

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

function LibraryToolbar({
  title,
  subtitle,
  onOpenSidebar,
  layout,
  onLayoutChange,
  query,
  onQueryChange,
}: {
  title: string;
  subtitle: string;
  onOpenSidebar: () => void;
  layout: LibraryLayout;
  onLayoutChange: (layout: LibraryLayout) => void;
  query: string;
  onQueryChange: (query: string) => void;
}) {
  return (
    <header className={styles["library-header"]}>
      <div className={styles["library-top"]}>
        <div className={styles["library-heading-group"]}>
          <Button className={styles["mobile-menu"]} aria-label="打开侧栏" onClick={onOpenSidebar}>
            <PanelLeft size={16} />
          </Button>
          <div className={styles["library-greeting"]}>
            <h1>{title}</h1>
            <p>{subtitle}</p>
          </div>
        </div>
        <div className={styles["library-top-actions"]}>
          <div className={styles["library-search"]} role="search" aria-label="当前文档视图">
            <Search size={14} aria-hidden="true" />
            <Input
              type="search"
              aria-label="搜索文档"
              placeholder="搜索文档…"
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
            />
            {query && (
              <Button
                className={styles["search-clear"]}
                aria-label="清空搜索"
                onClick={() => onQueryChange("")}
              >
                <X size={12} />
              </Button>
            )}
          </div>
          <div className={styles["layout-toggle"]} role="group" aria-label="视图切换">
            <Button
              className={styles["icon-action"]}
              aria-label="卡片视图"
              title="卡片视图"
              aria-pressed={layout === "grid"}
              onClick={() => onLayoutChange("grid")}
            >
              <LayoutGrid size={15} />
            </Button>
            <Button
              className={styles["icon-action"]}
              aria-label="列表视图"
              title="列表视图"
              aria-pressed={layout === "list"}
              onClick={() => onLayoutChange("list")}
            >
              <List size={15} />
            </Button>
          </div>
        </div>
      </div>
    </header>
  );
}

function DocumentCollection({
  docs,
  searchHits,
  searching,
  view,
  layout,
  folderId,
  query,
  loading,
  busy,
  recent,
  folderPath,
  onOpen,
  onCreate,
  onPin,
  onFavorite,
  onManage,
  onDownload,
}: {
  docs: DocumentMeta[];
  searchHits: DocumentSearchHit[] | null;
  searching: boolean;
  view: DocumentView;
  layout: LibraryLayout;
  folderId: string | null;
  query: string;
  loading: boolean;
  busy: boolean;
  recent: string[];
  folderPath: (id: string) => string;
  onOpen: (id: string) => void;
  onCreate: () => void;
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

  if (layout === "grid") {
    return (
      <section className={styles["library-results"]} aria-label="工作空间文档">
        {visibleDocuments.length ? (
          <div className={styles["doc-grid"]}>
            {visibleDocuments.map((entry) => (
              <m.article
                key={entry.id}
                className={styles["doc-card"]}
                whileHover={{ y: -2 }}
                transition={islandSpring}
                onClick={(event) => {
                  if (!(event.target as HTMLElement).closest("button")) onOpen(entry.id);
                }}
              >
                <div
                  className={styles["doc-card-head"]}
                  style={{ "--card-glow": getCardGlow(entry.id) } as React.CSSProperties}
                >
                  <div className={styles["doc-card-heading"]}>
                    <span className={styles["doc-card-icon"]} aria-hidden="true">
                      <FileText size={14} />
                    </span>
                    <button
                      type="button"
                      className={styles["doc-card-title"]}
                      onClick={() => onOpen(entry.id)}
                    >
                      {entry.title}
                    </button>
                  </div>
                  <div className={styles["doc-card-actions"]}>
                    <Button
                      className={styles["favorite-action"]}
                      aria-label={`${entry.isPinned ? "取消置顶" : "置顶"} ${entry.title}`}
                      aria-pressed={entry.isPinned}
                      title={entry.isPinned ? "取消置顶" : "置顶"}
                      onClick={() => onPin(entry.id)}
                    >
                      <Pin size={14} />
                    </Button>
                    <Button
                      className={styles["favorite-action"]}
                      aria-label={`${entry.isFavorited ? "取消收藏" : "收藏"} ${entry.title}`}
                      aria-pressed={entry.isFavorited}
                      title={entry.isFavorited ? "取消收藏" : "收藏"}
                      onClick={() => onFavorite(entry.id)}
                    >
                      <Star size={14} />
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
                </div>
                <div className={styles["doc-card-body"]}>
                  {snippetById.has(entry.id) ? (
                    <p className={styles["doc-card-snippet"]}>{snippetById.get(entry.id)}</p>
                  ) : entry.excerpt ? (
                    <div className={styles["doc-card-preview"]} aria-hidden="true">
                      <Markdown remarkPlugins={[remarkGfm]}>{entry.excerpt}</Markdown>
                    </div>
                  ) : (
                    <p className={styles["doc-card-empty"]}>空白文档</p>
                  )}
                </div>
                <footer className={styles["doc-card-meta"]}>
                  <span className={styles["doc-card-folder"]}>
                    {entry.folderId ? folderPath(entry.folderId) : "根目录"}
                  </span>
                  <time dateTime={entry.updatedAt}>
                    {new Date(entry.updatedAt).toLocaleString("zh-CN", {
                      month: "2-digit",
                      day: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                </footer>
              </m.article>
            ))}
          </div>
        ) : (
          <div className={styles["library-empty"]}>
            <span className={styles["library-empty-icon"]} aria-hidden="true">
              <FileText size={22} />
            </span>
            <p>
              {loading || searching
                ? "正在加载文档…"
                : normalizedQuery
                  ? "没有匹配的文档"
                  : documentViews[view].empty}
            </p>
            {!loading && !searching && !normalizedQuery && (
              <Button className={styles.primary} disabled={busy} onClick={onCreate}>
                <Plus size={15} />
                新建文档
              </Button>
            )}
          </div>
        )}
      </section>
    );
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
                <div className={styles["library-empty"]}>
                  <span className={styles["library-empty-icon"]} aria-hidden="true">
                    <FileText size={22} />
                  </span>
                  <p>
                    {loading || searching
                      ? "正在加载文档…"
                      : normalizedQuery
                        ? "没有匹配的文档"
                        : documentViews[view].empty}
                  </p>
                  {!loading && !searching && !normalizedQuery && (
                    <Button className={styles.primary} disabled={busy} onClick={onCreate}>
                      <Plus size={15} />
                      新建文档
                    </Button>
                  )}
                </div>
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
  userName,
  query,
  onQueryChange,
  onOpenSidebar,
  onOpenDocument,
  onDownload,
  children,
}: {
  library: ReturnType<typeof useDocumentLibrary>;
  userName: string;
  query: string;
  onQueryChange: (query: string) => void;
  onOpenSidebar: () => void;
  onOpenDocument: (id: string) => void;
  onDownload: (doc: DocumentMeta) => void;
  children: ReactNode;
}) {
  const { searchDocuments } = library;
  const trimmedQuery = query.trim();
  const [layout, setLayout] = useState<LibraryLayout>(readStoredLayout);
  const [searchState, setSearchState] = useState<{
    query: string;
    hits: DocumentSearchHit[];
  } | null>(null);

  function changeLayout(next: LibraryLayout) {
    setLayout(next);

    try {
      localStorage.setItem("formd.library.layout", next);
    } catch {
      // ignore storage errors
    }
  }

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

  const folderDocsCount = library.currentFolderId
    ? library.docs.filter((doc) => doc.folderId === library.currentFolderId).length
    : library.docs.length;

  const headingTitle = library.currentFolder
    ? library.currentFolder.name
    : library.view === "all"
      ? getGreeting(userName)
      : documentViews[library.view].label;

  return (
    <>
      <LibraryToolbar
        title={headingTitle}
        subtitle={
          library.currentFolder
            ? `文件夹 · 共 ${folderDocsCount} 篇文档`
            : `工作空间 · 共 ${folderDocsCount} 篇文档`
        }
        onOpenSidebar={onOpenSidebar}
        layout={layout}
        onLayoutChange={changeLayout}
        query={query}
        onQueryChange={onQueryChange}
      />
      {children}
      <DocumentCollection
        docs={library.docs}
        searchHits={searchHits}
        searching={searching}
        query={query}
        view={library.view}
        layout={layout}
        folderId={library.currentFolderId}
        loading={library.loading}
        busy={library.busy}
        recent={library.recent}
        folderPath={library.folderPath}
        onOpen={onOpenDocument}
        onCreate={library.createDocument}
        onPin={library.togglePin}
        onFavorite={library.toggleFavorite}
        onManage={library.manageEntry}
        onDownload={onDownload}
      />
    </>
  );
}
