import { AnimatePresence, LayoutGroup, m } from "motion/react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button, Input } from "../../ui";
import { islandSpring } from "../../ui/motion";
import { type DocumentMeta, type DocumentSearchHit, type Folder } from "@formd/shared";
import {
  ChevronLeft,
  Clock,
  FileText,
  FolderClosed,
  LayoutGrid,
  List,
  PanelLeft,
  Pin,
  Plus,
  Search,
  Star,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { EntryMenu, type EntryCommand } from "./LibraryControls";
import type { DocumentView, useDocumentLibrary } from "./useDocumentLibrary";
import styles from "../workspace/workspace.module.css";

type LibraryLayout = "grid" | "list";

type LibrarySort = "updated" | "created" | "title";

const sortLabels: Record<LibrarySort, string> = {
  updated: "最近更新",
  created: "创建时间",
  title: "标题",
};

function formatTodayDate(): string {
  const now = new Date();
  const datePart = now.toLocaleDateString("zh-CN", { month: "long", day: "numeric" });
  const weekdayPart = now.toLocaleDateString("zh-CN", { weekday: "long" });

  return `${datePart} · ${weekdayPart}`;
}

function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60_000);

  if (diffMin < 1) return "刚刚";
  if (diffMin < 60) return `${diffMin} 分钟前`;

  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} 小时前`;

  const now = new Date();
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const targetDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());

  if (targetDay.getTime() === yesterday.getTime()) {
    return `昨天 ${date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}`;
  }

  if (date.getFullYear() === now.getFullYear()) {
    return `${date.getMonth() + 1}月${date.getDate()}日`;
  }

  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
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
  showDate,
  onOpenSidebar,
  layout,
  onLayoutChange,
  sort,
  onSortChange,
  query,
  onQueryChange,
}: {
  title: string;
  showDate: boolean;
  onOpenSidebar: () => void;
  layout: LibraryLayout;
  onLayoutChange: (layout: LibraryLayout) => void;
  sort: LibrarySort;
  onSortChange: (sort: LibrarySort) => void;
  query: string;
  onQueryChange: (query: string) => void;
}) {
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <>
      <div className={styles["library-hero"]}>
        <div className={styles["library-hero-inner"]}>
          <div className={styles["library-heading-group"]}>
            <Button className={styles["mobile-menu"]} aria-label="打开侧栏" onClick={onOpenSidebar}>
              <PanelLeft size={16} />
            </Button>
            <div className={styles["library-greeting"]}>
              {showDate && <span className={styles["library-date"]}>{formatTodayDate()}</span>}
              <h1>{title}</h1>
            </div>
          </div>
        </div>
      </div>
      <header className={styles["library-header"]}>
        <div className={styles["library-top"]}>
          <div className={styles["library-sort"]} role="group" aria-label="排序方式">
            {(Object.keys(sortLabels) as LibrarySort[]).map((key) => (
              <Button
                key={key}
                className={styles["sort-pill"]}
                aria-pressed={sort === key}
                onClick={() => onSortChange(key)}
              >
                {sortLabels[key]}
              </Button>
            ))}
          </div>
          <div className={styles["library-top-actions"]}>
            <div className={styles["library-search"]} role="search" aria-label="当前文档视图">
              <Search size={14} aria-hidden="true" />
              <Input
                ref={searchInputRef}
                type="search"
                aria-label="搜索文档"
                placeholder="搜索文档…"
                value={query}
                onChange={(event) => onQueryChange(event.target.value)}
              />
              {query ? (
                <Button
                  className={styles["search-clear"]}
                  aria-label="清空搜索"
                  onClick={() => onQueryChange("")}
                >
                  <X size={12} />
                </Button>
              ) : (
                <kbd className={styles["search-kbd"]} aria-hidden="true">
                  ⌘K
                </kbd>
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
    </>
  );
}

function DocumentCollection({
  docs,
  folders,
  searchHits,
  searching,
  view,
  layout,
  sort,
  folderId,
  query,
  loading,
  busy,
  recent,
  folderPath,
  onOpen,
  onChooseFolder,
  onCreate,
  onPin,
  onFavorite,
  onManage,
  onDownload,
}: {
  docs: DocumentMeta[];
  folders: Folder[];
  searchHits: DocumentSearchHit[] | null;
  searching: boolean;
  view: DocumentView;
  layout: LibraryLayout;
  sort: LibrarySort;
  folderId: string | null;
  query: string;
  loading: boolean;
  busy: boolean;
  recent: string[];
  folderPath: (id: string) => string;
  onOpen: (id: string) => void;
  onChooseFolder: (id: string) => void;
  onCreate: () => void;
  onPin: (id: string) => void;
  onFavorite: (id: string) => void;
  onManage: (entry: Folder | DocumentMeta, command: EntryCommand) => void;
  onDownload: (doc: DocumentMeta) => void;
}) {
  const [openFolderId, setOpenFolderId] = useState<string | null>(null);

  useEffect(() => {
    if (!openFolderId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenFolderId(null);
    };
    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openFolderId]);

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

    if (view === "recent") {
      visibleDocuments.sort((a, b) => recentOrder.get(a.id)! - recentOrder.get(b.id)!);
    } else if (sort === "created") {
      visibleDocuments.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } else if (sort === "title") {
      visibleDocuments.sort((a, b) => a.title.localeCompare(b.title, "zh-CN"));
    } else {
      visibleDocuments.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
  }

  if (layout === "grid") {
    const showFolders = !normalizedQuery && view === "all";
    const childFolders = showFolders
      ? folders.filter((folder) => (folder.parentId ?? null) === folderId)
      : [];
    const showSplit = !normalizedQuery && view === "all" && !folderId;
    const pinnedDocs = showSplit ? visibleDocuments.filter((doc) => doc.isPinned) : [];
    const regularDocs = showSplit
      ? visibleDocuments.filter((doc) => !doc.isPinned)
      : visibleDocuments;

    const renderFolderCard = (folder: Folder) => {
      const folderDocs = docs
        .filter((doc) => doc.folderId === folder.id)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      const subFolderCount = folders.filter((item) => item.parentId === folder.id).length;
      const totalItems = folderDocs.length + subFolderCount;
      const leadDoc = folderDocs[0];

      const isOpened = openFolderId === folder.id;

      return (
        <div key={folder.id} className={styles["folder-slot"]}>
          {!isOpened && (
            <m.article
              layoutId={`folder-shell-${folder.id}`}
              className={styles["folder-card"]}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.985 }}
              transition={islandSpring}
              onClick={(event) => {
                if (!(event.target as HTMLElement).closest("button")) {
                  setOpenFolderId(folder.id);
                }
              }}
            >
              <div className={styles["doc-card-actions"]}>
                <EntryMenu
                  name={folder.name}
                  busy={busy}
                  onManage={(command) => onManage(folder, command)}
                />
              </div>
              <div className={styles["doc-paper"]}>
                <div className={styles["doc-paper-content"]} aria-hidden="true">
                  {leadDoc ? (
                    <>
                      <div className={styles["doc-paper-title"]}>{leadDoc.title}</div>
                      {leadDoc.excerpt ? (
                        <div className={styles["doc-card-preview"]}>
                          <Markdown remarkPlugins={[remarkGfm]}>{leadDoc.excerpt}</Markdown>
                        </div>
                      ) : (
                        <p className={styles["doc-card-empty"]}>空白文档</p>
                      )}
                    </>
                  ) : (
                    <p className={styles["doc-card-empty"]}>空文件夹</p>
                  )}
                </div>
              </div>
              <div className={styles["doc-caption"]}>
                <button
                  type="button"
                  className={styles["doc-caption-title"]}
                  onClick={() => setOpenFolderId(folder.id)}
                >
                  {folder.name}
                </button>
                <div className={styles["doc-caption-meta"]}>
                  <FolderClosed size={11} aria-hidden="true" />
                  <span>{totalItems} 项</span>
                </div>
              </div>
            </m.article>
          )}
        </div>
      );
    };

    const renderCard = (entry: DocumentMeta) => (
      <m.article
        key={entry.id}
        className={styles["doc-card"]}
        whileHover={{ y: -2 }}
        whileTap={{ scale: 0.985 }}
        transition={islandSpring}
        onClick={(event) => {
          if (!(event.target as HTMLElement).closest("button")) onOpen(entry.id);
        }}
      >
        <div className={styles["doc-card-actions"]}>
          <Button
            className={styles["pin-action"]}
            aria-label={`${entry.isPinned ? "取消置顶" : "置顶"} ${entry.title}`}
            aria-pressed={entry.isPinned}
            title={entry.isPinned ? "取消置顶" : "置顶"}
            onClick={() => onPin(entry.id)}
          >
            <Pin size={13} />
          </Button>
          <Button
            className={styles["favorite-action"]}
            aria-label={`${entry.isFavorited ? "取消收藏" : "收藏"} ${entry.title}`}
            aria-pressed={entry.isFavorited}
            title={entry.isFavorited ? "取消收藏" : "收藏"}
            onClick={() => onFavorite(entry.id)}
          >
            <Star size={13} />
          </Button>
          <EntryMenu
            name={entry.title}
            busy={busy}
            onManage={(command) => onManage(entry, command)}
            onDownload={() => void onDownload(entry)}
          />
        </div>
        <div className={styles["doc-paper"]}>
          <div className={styles["doc-paper-content"]} aria-hidden="true">
            <div className={styles["doc-paper-title"]}>{entry.title}</div>
            {snippetById.has(entry.id) ? (
              <p className={styles["doc-card-snippet"]}>{snippetById.get(entry.id)}</p>
            ) : entry.excerpt ? (
              <div className={styles["doc-card-preview"]}>
                <Markdown remarkPlugins={[remarkGfm]}>{entry.excerpt}</Markdown>
              </div>
            ) : (
              <p className={styles["doc-card-empty"]}>空白文档</p>
            )}
          </div>
        </div>
        <div className={styles["doc-caption"]}>
          <button
            type="button"
            className={styles["doc-caption-title"]}
            onClick={() => onOpen(entry.id)}
          >
            {entry.title}
          </button>
          <div className={styles["doc-caption-meta"]}>
            <time
              dateTime={entry.updatedAt}
              title={new Date(entry.updatedAt).toLocaleString("zh-CN")}
            >
              {formatRelativeTime(entry.updatedAt)}
            </time>
            {entry.folderId && (
              <>
                <span aria-hidden="true">·</span>
                <span className={styles["doc-caption-folder"]}>{folderPath(entry.folderId)}</span>
              </>
            )}
          </div>
        </div>
      </m.article>
    );

    const activeModalFolder = openFolderId
      ? folders.find((folder) => folder.id === openFolderId) ?? null
      : null;
    const modalSubFolders = activeModalFolder
      ? folders.filter((folder) => folder.parentId === activeModalFolder.id)
      : [];
    const modalDocs = activeModalFolder
      ? docs
          .filter((doc) => doc.folderId === activeModalFolder.id)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      : [];

    return (
      <LayoutGroup>
        <section className={styles["library-results"]} aria-label="工作空间文档">
          {visibleDocuments.length || childFolders.length ? (
            <div className={styles["library-sections"]}>
              {childFolders.length > 0 && (
                <div className={styles["library-section"]}>
                  <h2 className={styles["library-section-title"]}>文件夹</h2>
                  <div className={styles["doc-grid"]}>{childFolders.map(renderFolderCard)}</div>
                </div>
              )}
              {pinnedDocs.length > 0 && (
                <div className={styles["library-section"]}>
                  <h2 className={styles["library-section-title"]}>置顶</h2>
                  <div className={styles["doc-grid"]}>{pinnedDocs.map(renderCard)}</div>
                </div>
              )}
              <div className={styles["library-section"]}>
                {(pinnedDocs.length > 0 || childFolders.length > 0) && (
                  <h2 className={styles["library-section-title"]}>文档</h2>
                )}
                <div className={styles["doc-grid"]}>
                  {regularDocs.map(renderCard)}
                  {!normalizedQuery && view === "all" && (
                    <button
                      type="button"
                      className={styles["doc-card-new"]}
                      disabled={busy}
                      onClick={onCreate}
                    >
                      <span className={styles["doc-paper-new"]} aria-hidden="true">
                        <Plus size={20} strokeWidth={1.5} />
                      </span>
                      <span className={styles["doc-caption-title-muted"]}>新建文档</span>
                    </button>
                  )}
                </div>
              </div>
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

          <AnimatePresence>
            {activeModalFolder && (
              <div
                className={styles["folder-stage-root"]}
                role="dialog"
                aria-modal="true"
                aria-label={activeModalFolder.name}
              >
                <m.div
                  className={styles["folder-modal-backdrop"]}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  onClick={() => setOpenFolderId(null)}
                />

                <div className={styles["folder-fan-overlay"]}>
                  <div className={styles["folder-fan-stage"]}>
                    {modalSubFolders.length > 0 || modalDocs.length > 0 ? (
                      <div className={styles["folder-fan-hand"]}>
                        {(() => {
                          const total = modalSubFolders.length + modalDocs.length;
                          const mid = (total - 1) / 2;
                          const spreadAngle = total > 7 ? 2.4 : 4.5;

                          return (
                            <>
                              {modalSubFolders.map((sub, index) => {
                                const offset = index - mid;
                                const rotate = Math.max(-18, Math.min(18, offset * spreadAngle));
                                const arcY = Math.min(36, offset * offset * 3.8);

                                return (
                                  <m.div
                                    key={sub.id}
                                    className={styles["folder-fan-card"]}
                                    style={{ zIndex: index + 1 }}
                                    initial={{ opacity: 0, y: 185, scale: 0.72, rotate: 0 }}
                                    animate={{ opacity: 1, y: arcY, scale: 1, rotate }}
                                    exit={{ opacity: 0, y: 185, scale: 0.72, rotate: 0 }}
                                    whileHover={{
                                      y: arcY - 28,
                                      rotate: 0,
                                      scale: 1.07,
                                      zIndex: 60,
                                    }}
                                    transition={{
                                      type: "spring",
                                      stiffness: 330,
                                      damping: 26,
                                      delay: Math.min(0.06 + index * 0.045, 0.32),
                                    }}
                                  >
                                    {renderFolderCard(sub)}
                                  </m.div>
                                );
                              })}
                              {modalDocs.map((entry, idx) => {
                                const index = modalSubFolders.length + idx;
                                const offset = index - mid;
                                const rotate = Math.max(-18, Math.min(18, offset * spreadAngle));
                                const arcY = Math.min(36, offset * offset * 3.8);

                                return (
                                  <m.div
                                    key={entry.id}
                                    className={styles["folder-fan-card"]}
                                    style={{ zIndex: index + 1 }}
                                    initial={{ opacity: 0, y: 185, scale: 0.72, rotate: 0 }}
                                    animate={{ opacity: 1, y: arcY, scale: 1, rotate }}
                                    exit={{ opacity: 0, y: 185, scale: 0.72, rotate: 0 }}
                                    whileHover={{
                                      y: arcY - 28,
                                      rotate: 0,
                                      scale: 1.07,
                                      zIndex: 60,
                                    }}
                                    transition={{
                                      type: "spring",
                                      stiffness: 330,
                                      damping: 26,
                                      delay: Math.min(0.06 + index * 0.045, 0.34),
                                    }}
                                    onClick={() => setOpenFolderId(null)}
                                  >
                                    {renderCard(entry)}
                                  </m.div>
                                );
                              })}
                            </>
                          );
                        })()}
                      </div>
                    ) : (
                      <div className={styles["folder-fan-empty"]}>这个文件夹里还没有文档</div>
                    )}
                  </div>

                  {/* Shared-element Folder Pocket Dock at bottom center */}
                  <m.div
                    layoutId={`folder-shell-${activeModalFolder.id}`}
                    className={styles["folder-pocket-dock"]}
                    transition={islandSpring}
                  >
                    <div className={styles["folder-pocket-mouth"]} aria-hidden="true" />
                    <div className={styles["folder-pocket-front"]}>
                      <div className={styles["folder-modal-title"]}>
                        {activeModalFolder.parentId && (
                          <Button
                            className={styles["icon-action"]}
                            aria-label="返回上级文件夹"
                            onClick={() => setOpenFolderId(activeModalFolder.parentId)}
                          >
                            <ChevronLeft size={16} />
                          </Button>
                        )}
                        <FolderClosed size={16} aria-hidden="true" />
                        <h2>{activeModalFolder.name}</h2>
                        <span className={styles["folder-modal-count"]}>
                          {modalSubFolders.length + modalDocs.length} 项
                        </span>
                      </div>
                      <Button
                        className={styles["icon-action"]}
                        aria-label="关闭文件夹"
                        onClick={() => setOpenFolderId(null)}
                      >
                        <X size={16} />
                      </Button>
                    </div>
                  </m.div>
                </div>
              </div>
            )}
          </AnimatePresence>
        </section>
      </LayoutGroup>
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
                    className={styles["pin-action"]}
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
  const [sort, setSort] = useState<LibrarySort>("updated");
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

  const headingTitle = library.currentFolder
    ? library.currentFolder.name
    : library.view === "all"
      ? getGreeting(userName)
      : documentViews[library.view].label;

  return (
    <div className={styles["library-scroll"]}>
      <LibraryToolbar
        title={headingTitle}
        showDate={!library.currentFolder && library.view === "all"}
        onOpenSidebar={onOpenSidebar}
        layout={layout}
        onLayoutChange={changeLayout}
        sort={sort}
        onSortChange={setSort}
        query={query}
        onQueryChange={onQueryChange}
      />
      {children}
      <DocumentCollection
        docs={library.docs}
        folders={library.folders}
        searchHits={searchHits}
        searching={searching}
        query={query}
        view={library.view}
        layout={layout}
        sort={sort}
        folderId={library.currentFolderId}
        loading={library.loading}
        busy={library.busy}
        recent={library.recent}
        folderPath={library.folderPath}
        onOpen={onOpenDocument}
        onChooseFolder={library.chooseFolder}
        onCreate={library.createDocument}
        onPin={library.togglePin}
        onFavorite={library.toggleFavorite}
        onManage={library.manageEntry}
        onDownload={onDownload}
      />
    </div>
  );
}
