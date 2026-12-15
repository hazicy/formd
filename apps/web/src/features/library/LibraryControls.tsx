import {
  Button,
  ModalActions,
  ModalClose,
  DropdownMenu,
  DropdownMenuItem,
  Input,
  Modal,
  SelectField,
  type SelectOption,
} from "../../ui";
import {
  dragAndDropFeature,
  hotkeysCoreFeature,
  renamingFeature,
  syncDataLoaderFeature,
} from "@headless-tree/core";
import { useTree } from "@headless-tree/react";
import { type Folder, type DocumentMeta } from "@formd/shared";
import { ChevronDown, ChevronRight, FileText, FolderClosed, Ellipsis } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import styles from "../workspace/workspace.module.css";

export type LibraryAction = {
  title: string;
  description?: string;
  initialName?: string;
  destination?: { initialValue: string; options: SelectOption[] };
  run: (name: string) => void;
};

export function ActionDialog({ action, close }: { action: LibraryAction; close: () => void }) {
  const [name, setName] = useState(action.initialName ?? "");
  const [destination, setDestination] = useState(action.destination?.initialValue ?? "");
  const naming = action.initialName !== undefined;

  return (
    <Modal title={action.title} description={action.description} onClose={close}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (naming && !name.trim()) return;
          close();
          action.run(action.destination ? destination : name.trim());
        }}
      >
        {naming && (
          <Input
            aria-label="文件夹名称"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        )}
        {action.destination && (
          <SelectField
            label="移动文件夹到"
            value={destination}
            options={action.destination.options}
            onChange={(id) => setDestination(id ?? "")}
          />
        )}
        <ModalActions>
          <ModalClose render={<Button />}>取消</ModalClose>
          <Button
            type="submit"
            className={!action.destination && !naming ? styles.danger : styles.primary}
            disabled={naming && !name.trim()}
          >
            {action.destination ? "移动" : naming ? "保存" : "删除"}
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

const ROOT = "workspace-root";
const INLINE_CREATE_ID = "__inline-create__";
const ROOT_FOLDER: Folder = {
  id: ROOT,
  ownerId: "",
  name: "文档库",
  parentId: null,
  createdAt: "",
  updatedAt: "",
};

export type InlineCreateState = {
  type: "folder" | "document";
  parentId: string | null;
} | null;

function InlineCreateRow({
  type,
  level,
  onCommit,
  onCancel,
}: {
  type: "folder" | "document";
  level: number;
  onCommit: (name: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState("");
  const settled = useRef(false);

  function commit() {
    if (settled.current) return;
    settled.current = true;
    const trimmed = value.trim();
    if (trimmed) onCommit(trimmed);
    else onCancel();
  }

  function cancel() {
    if (settled.current) return;
    settled.current = true;
    onCancel();
  }

  return (
    <div
      className={`${styles["tree-item"]} ${styles["tree-inline-row"]}`}
      style={{ paddingInlineStart: `calc(var(--space-2) + ${level} * var(--space-4))` }}
    >
      <span className={styles["tree-indent"]} />
      {type === "folder" ? <FolderClosed size={15} /> : <FileText size={15} />}
      <input
        className={styles["tree-inline-input"]}
        type="text"
        autoFocus
        placeholder={type === "folder" ? "新建文件夹名称…" : "新建文档标题…"}
        aria-label={type === "folder" ? "新建文件夹名称" : "新建文档标题"}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          } else if (event.key === "Escape") {
            event.preventDefault();
            cancel();
          }
        }}
      />
    </div>
  );
}

export type EntryCommand = "rename" | "move" | "delete";

export function EntryMenu({
  name,
  busy,
  onManage,
  favorite,
  onDownload,
}: {
  name: string;
  busy: boolean;
  onManage: (command: EntryCommand) => void;
  favorite?: { active: boolean; toggle: () => void };
  onDownload?: () => void;
}) {
  return (
    <DropdownMenu
      label={`「${name}」的更多操作`}
      disabled={busy}
      triggerClassName={styles["tree-more"]}
      trigger={<Ellipsis size={15} />}
    >
      {favorite && (
        <DropdownMenuItem onClick={favorite.toggle}>
          {favorite.active ? "取消收藏" : "收藏"}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onClick={() => onManage("rename")}>重命名</DropdownMenuItem>
      <DropdownMenuItem onClick={() => onManage("move")}>移动到…</DropdownMenuItem>
      {onDownload && <DropdownMenuItem onClick={onDownload}>下载 Markdown</DropdownMenuItem>}
      <DropdownMenuItem onClick={() => onManage("delete")}>删除</DropdownMenuItem>
    </DropdownMenu>
  );
}

export function FolderTree({
  folders,
  docs,
  selected,
  activeDocument,
  hidden,
  busy,
  inlineCreate,
  onCommitCreate,
  onCancelCreate,
  onRename,
  onMove,
  onManage,
  onChoose,
  onOpen,
  onDownload,
}: {
  folders: Folder[];
  docs: DocumentMeta[];
  activeDocument: string;
  hidden: boolean;
  busy: boolean;
  inlineCreate: InlineCreateState;
  onCommitCreate: (name: string) => void;
  onCancelCreate: () => void;
  onRename: (entry: Folder | DocumentMeta, name: string) => void;
  onMove: (entry: Folder | DocumentMeta, targetFolderId: string | null) => void;
  onManage: (entry: Folder | DocumentMeta, command: EntryCommand) => void;
  onOpen: (id: string) => void;
  onDownload: (doc: DocumentMeta) => void;
  selected: string | null;
  onChoose: (id: string) => void;
}) {
  const [rootDropActive, setRootDropActive] = useState(false);

  const data = useMemo(() => {
    const items = new Map<string, Folder | DocumentMeta>([[ROOT, ROOT_FOLDER]]);
    const children = new Map<string, string[]>();

    for (const entry of [...folders, ...docs]) {
      items.set(entry.id, entry);
      const parent = ("parentId" in entry ? entry.parentId : entry.folderId) ?? ROOT;
      const siblings = children.get(parent) ?? [];
      siblings.push(entry.id);
      children.set(parent, siblings);
    }

    if (inlineCreate) {
      const parent = inlineCreate.parentId ?? ROOT;
      const siblings = children.get(parent) ?? [];
      children.set(parent, [INLINE_CREATE_ID, ...siblings]);
    }

    return { items, children };
  }, [folders, docs, inlineCreate]);

  const tree = useTree<Folder | DocumentMeta>({
    rootItemId: ROOT,
    getItemName: (item) => {
      if (item.getId() === INLINE_CREATE_ID) return "";
      const entry = item.getItemData();

      return "name" in entry ? entry.name : entry.title;
    },
    isItemFolder: (item) => {
      const id = item.getId();
      if (id === INLINE_CREATE_ID) return false;
      const entry = item.getItemData();

      return id === ROOT || "parentId" in entry;
    },
    onPrimaryAction: (item) => {
      if (item.getId() === INLINE_CREATE_ID) return;
      if ("parentId" in item.getItemData()) onChoose(item.getId());
      else onOpen(item.getId());
    },
    onRename: (item, value) => {
      if (item.getId() === INLINE_CREATE_ID) return;
      onRename(item.getItemData(), value);
    },
    canDrag: (items) => items.every((item) => item.getId() !== INLINE_CREATE_ID),
    canDrop: (items, target) => {
      const targetId = target.item.getId();
      if (targetId === INLINE_CREATE_ID) return false;
      const targetData = target.item.getItemData();
      if (targetId !== ROOT && !("parentId" in targetData)) return false;

      return items.every((item) => item.getId() !== targetId);
    },
    onDrop: (items, target) => {
      const targetId = target.item.getId() === ROOT ? null : target.item.getId();
      for (const item of items) {
        if (item.getId() !== INLINE_CREATE_ID) {
          onMove(item.getItemData(), targetId);
        }
      }
    },
    dataLoader: {
      getItem: (id) => data.items.get(id) ?? ROOT_FOLDER,
      getChildren: (id) => data.children.get(id) ?? [],
    },
    features: [syncDataLoaderFeature, hotkeysCoreFeature, renamingFeature, dragAndDropFeature],
  });

  useEffect(() => {
    tree.rebuildTree();
  }, [tree, data]);

  useEffect(() => {
    if (inlineCreate?.parentId) {
      tree.getItemInstance(inlineCreate.parentId)?.expand();
    }
  }, [tree, inlineCreate]);

  const treeContainerProps = tree.getContainerProps("文档库文件树");

  return (
    <div
      {...treeContainerProps}
      className={styles["folder-tree"]}
      data-root-drop={rootDropActive ? "true" : undefined}
      hidden={hidden}
      onDragOver={(event) => {
        treeContainerProps.onDragOver?.(event);
        if (event.target === event.currentTarget) {
          event.preventDefault();
          if (!rootDropActive) setRootDropActive(true);
        } else if (rootDropActive) {
          setRootDropActive(false);
        }
      }}
      onDragLeave={(event) => {
        treeContainerProps.onDragLeave?.(event);
        if (event.target === event.currentTarget) setRootDropActive(false);
      }}
      onDrop={(event) => {
        if (event.target === event.currentTarget) {
          event.preventDefault();
          setRootDropActive(false);
          const dragged = tree.getState().dnd?.draggedItems ?? [];
          for (const item of dragged) {
            if (item.getId() !== INLINE_CREATE_ID) {
              onMove(item.getItemData(), null);
            }
          }
          return;
        }
        setRootDropActive(false);
        treeContainerProps.onDrop?.(event);
      }}
    >
      {tree.getItems().map((item) => {
        if (item.getId() === INLINE_CREATE_ID && inlineCreate) {
          return (
            <InlineCreateRow
              key={INLINE_CREATE_ID}
              type={inlineCreate.type}
              level={item.getItemMeta().level}
              onCommit={onCommitCreate}
              onCancel={onCancelCreate}
            />
          );
        }

        const props = item.getProps();
        const entry = item.getItemData();
        const isFolder = "parentId" in entry;
        const hasChildren = (data.children.get(item.getId())?.length ?? 0) > 0;
        const renaming = item.isRenaming();

        if (renaming) {
          return (
            <div
              key={item.getId()}
              className={`${styles["tree-item"]} ${styles["tree-inline-row"]}`}
              style={{
                paddingInlineStart: `calc(var(--space-2) + ${item.getItemMeta().level} * var(--space-4))`,
              }}
            >
              {isFolder && hasChildren ? (
                item.isExpanded() ? (
                  <ChevronDown size={13} />
                ) : (
                  <ChevronRight size={13} />
                )
              ) : (
                <span className={styles["tree-indent"]} />
              )}
              {isFolder ? <FolderClosed size={15} /> : <FileText size={15} />}
              <input
                {...item.getRenameInputProps()}
                className={styles["tree-inline-input"]}
                autoFocus
                onKeyDown={(event) => {
                  event.stopPropagation();
                  item.getRenameInputProps().onKeyDown?.(event);
                }}
              />
            </div>
          );
        }

        const row = (
          <Button
            {...props}
            key={item.getId()}
            aria-current={
              activeDocument === item.getId()
                ? "page"
                : !activeDocument && selected === item.getId()
                  ? "location"
                  : undefined
            }
            data-drag-target={item.isDragTarget() ? "true" : undefined}
            className={styles["tree-item"]}
            style={{
              paddingInlineStart: `calc(var(--space-2) + ${item.getItemMeta().level} * var(--space-4))`,
            }}
          >
            {isFolder && hasChildren ? (
              item.isExpanded() ? (
                <ChevronDown size={13} />
              ) : (
                <ChevronRight size={13} />
              )
            ) : (
              <span className={styles["tree-indent"]} />
            )}
            {isFolder ? <FolderClosed size={15} /> : <FileText size={15} />}
            <span>{item.getItemName()}</span>
          </Button>
        );

        return (
          <div key={item.getId()} className={styles["tree-entry-row"]} role="presentation">
            {row}
            <EntryMenu
              name={item.getItemName()}
              busy={busy}
              onManage={(command) => {
                if (command === "rename") {
                  item.startRenaming();
                } else {
                  onManage(entry, command);
                }
              }}
              onDownload={isFolder ? undefined : () => onDownload(entry)}
            />
          </div>
        );
      })}
    </div>
  );
}
