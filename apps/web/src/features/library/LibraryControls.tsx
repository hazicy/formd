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
} from '../../ui';
import { hotkeysCoreFeature, syncDataLoaderFeature } from '@headless-tree/core';
import { useTree } from '@headless-tree/react';
import { type Folder, type DocumentMeta } from '@formd/shared';
import {
  ChevronDown,
  ChevronRight,
  FileText,
  FolderClosed,
  Ellipsis,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import styles from '../workspace/workspace.module.css';

export type LibraryAction = {
  title: string;
  description?: string;
  initialName?: string;
  destination?: { initialValue: string; options: SelectOption[] };
  run: (name: string) => void;
};

export function ActionDialog({
  action,
  close,
}: {
  action: LibraryAction;
  close: () => void;
}) {
  const [name, setName] = useState(action.initialName ?? '');
  const [destination, setDestination] = useState(
    action.destination?.initialValue ?? '',
  );
  const naming = action.initialName !== undefined;
  return (
    <Modal
      title={action.title}
      description={action.description}
      onClose={close}
    >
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
            onChange={(id) => setDestination(id ?? '')}
          />
        )}
        <ModalActions>
          <ModalClose render={<Button />}>取消</ModalClose>
          <Button
            type="submit"
            className={styles.primary}
            disabled={naming && !name.trim()}
          >
            {action.destination ? '移动' : naming ? '保存' : '删除'}
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

const ROOT = 'workspace-root';
const ROOT_FOLDER: Folder = {
  id: ROOT,
  ownerId: '',
  name: '文档库',
  parentId: null,
  createdAt: '',
  updatedAt: '',
};

export type EntryCommand = 'rename' | 'move' | 'delete';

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
      triggerClassName={styles['tree-more']}
      trigger={<Ellipsis size={15} />}
    >
      {favorite && (
        <DropdownMenuItem onClick={favorite.toggle}>
          {favorite.active ? '取消收藏' : '收藏'}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onClick={() => onManage('rename')}>
        重命名
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => onManage('move')}>
        移动到…
      </DropdownMenuItem>
      {onDownload && (
        <DropdownMenuItem onClick={onDownload}>下载 Markdown</DropdownMenuItem>
      )}
      <DropdownMenuItem onClick={() => onManage('delete')}>
        删除
      </DropdownMenuItem>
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
  onManage: (entry: Folder | DocumentMeta, command: EntryCommand) => void;
  onOpen: (id: string) => void;
  onDownload: (doc: DocumentMeta) => void;
  selected: string | null;
  onChoose: (id: string) => void;
}) {
  const data = useMemo(() => {
    const items = new Map<string, Folder | DocumentMeta>([[ROOT, ROOT_FOLDER]]);
    const children = new Map<string, string[]>();
    for (const entry of [...folders, ...docs]) {
      items.set(entry.id, entry);
      const parent =
        ('parentId' in entry ? entry.parentId : entry.folderId) ?? ROOT;
      const siblings = children.get(parent) ?? [];
      siblings.push(entry.id);
      children.set(parent, siblings);
    }
    return { items, children };
  }, [folders, docs]);

  const tree = useTree<Folder | DocumentMeta>({
    rootItemId: ROOT,
    getItemName: (item) => {
      const entry = item.getItemData();
      return 'name' in entry ? entry.name : entry.title;
    },
    isItemFolder: (item) => data.children.has(item.getId()),
    onPrimaryAction: (item) => {
      if ('parentId' in item.getItemData()) onChoose(item.getId());
      else onOpen(item.getId());
    },
    dataLoader: {
      getItem: (id) => data.items.get(id) ?? ROOT_FOLDER,
      getChildren: (id) => data.children.get(id) ?? [],
    },
    features: [syncDataLoaderFeature, hotkeysCoreFeature],
  });
  useEffect(() => {
    tree.rebuildTree();
  }, [tree, data]);

  return (
    <div
      {...tree.getContainerProps('文档库文件树')}
      className={styles['folder-tree']}
      hidden={hidden}
    >
      {tree.getItems().map((item) => {
        const props = item.getProps();
        const entry = item.getItemData();
        const row = (
          <Button
            {...props}
            key={item.getId()}
            aria-current={
              activeDocument === item.getId()
                ? 'page'
                : !activeDocument && selected === item.getId()
                  ? 'location'
                  : undefined
            }
            className={styles['tree-item']}
            style={{
              paddingInlineStart: `calc(var(--space-2) + ${item.getItemMeta().level} * var(--space-4))`,
            }}
          >
            {item.isFolder() ? (
              item.isExpanded() ? (
                <ChevronDown size={13} />
              ) : (
                <ChevronRight size={13} />
              )
            ) : (
              <span className={styles['tree-indent']} />
            )}
            {'parentId' in entry ? (
              <FolderClosed size={15} />
            ) : (
              <FileText size={15} />
            )}
            <span>{item.getItemName()}</span>
          </Button>
        );
        return (
          <div
            key={item.getId()}
            className={styles['tree-entry-row']}
            role="presentation"
          >
            {row}
            <EntryMenu
              name={item.getItemName()}
              busy={busy}
              onManage={(command) => onManage(entry, command)}
              onDownload={
                'parentId' in entry ? undefined : () => onDownload(entry)
              }
            />
          </div>
        );
      })}
    </div>
  );
}
