import { type Folder } from '@formd/shared';
import { Clock, Files, FolderPlus, Home, Plus } from 'lucide-react-native';
import { useState, type ReactElement } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { styles } from './libraryStyles';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  colors,
} from './ui';
import { useWorkspace } from '../lib/workspace';
import { type LibraryTab } from '../lib/navigation';

export function LibraryDock({
  active,
  onTab,
  onCreate,
  onCreateFolder,
}: {
  active: LibraryTab | null;
  onTab: (tab: LibraryTab) => void;
  onCreate: () => void;
  onCreateFolder: () => void;
}) {
  const insets = useSafeAreaInsets();
  const dockBottom = Math.max(insets.bottom, 12) + 8;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.dockWrap, { bottom: dockBottom }]}
    >
      <View style={styles.dockNavPill}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="首页"
          onPress={() => onTab('home')}
          style={[styles.dockTab, active === 'home' && styles.dockTabActive]}
        >
          <Home
            size={20}
            color={active === 'home' ? colors.accent : colors.brandMuted}
            strokeWidth={1.9}
          />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="所有文档"
          onPress={() => onTab('all')}
          style={[styles.dockTab, active === 'all' && styles.dockTabActive]}
        >
          <Files
            size={20}
            color={active === 'all' ? colors.accent : colors.brandMuted}
            strokeWidth={1.9}
          />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="最近编辑"
          onPress={() => onTab('recent')}
          style={[styles.dockTab, active === 'recent' && styles.dockTabActive]}
        >
          <Clock
            size={20}
            color={active === 'recent' ? colors.accent : colors.brandMuted}
            strokeWidth={1.9}
          />
        </Pressable>
      </View>

      <View style={styles.dockActionPill}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="新建文件夹"
          onPress={onCreateFolder}
          style={({ pressed }) => [
            styles.dockSecondaryBtn,
            pressed && styles.pressedSurface,
          ]}
        >
          <FolderPlus size={19} color={colors.brandMuted} strokeWidth={1.9} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="新建文档"
          onPress={onCreate}
          style={({ pressed }) => [
            styles.dockPrimaryBtn,
            pressed && styles.dockPrimaryBtnPressed,
          ]}
        >
          <Plus size={20} color={colors.brandForeground} strokeWidth={2.3} />
        </Pressable>
      </View>
    </View>
  );
}

/** Returns an `open` trigger plus the dialog element to render once. */
export function useCreateFolderDialog(): {
  open: () => void;
  dialog: ReactElement;
} {
  const { createFolder } = useWorkspace();
  const [showCreateFolder, setShowCreateFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);

  async function handleCreateFolder() {
    const trimmed = newFolderName.trim();
    if (!trimmed || creatingFolder) return;
    setCreatingFolder(true);
    const created: Folder | null = await createFolder(trimmed);
    setCreatingFolder(false);
    if (created) {
      setNewFolderName('');
      setShowCreateFolder(false);
    }
  }

  const dialog = (
    <Dialog
      open={showCreateFolder}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !creatingFolder) {
          setShowCreateFolder(false);
          setNewFolderName('');
        }
      }}
    >
      <DialogContent closeOnOverlayPress={!creatingFolder}>
        <DialogTitle>新建文件夹</DialogTitle>
        <DialogDescription>用文件夹整理你的 Markdown 文档。</DialogDescription>
        <TextInput
          accessibilityLabel="文件夹名称"
          style={styles.dialogInput}
          value={newFolderName}
          onChangeText={setNewFolderName}
          placeholder="例如：工作笔记、灵感归档"
          placeholderTextColor={colors.textFooter}
          autoFocus
          editable={!creatingFolder}
          returnKeyType="done"
          onSubmitEditing={() => void handleCreateFolder()}
        />
        <View style={styles.dialogActions}>
          <Button
            label="取消"
            disabled={creatingFolder}
            onPress={() => {
              setShowCreateFolder(false);
              setNewFolderName('');
            }}
          />
          <Button
            variant="primary"
            label={creatingFolder ? '创建中…' : '创建'}
            disabled={creatingFolder || !newFolderName.trim()}
            onPress={() => void handleCreateFolder()}
          />
        </View>
      </DialogContent>
    </Dialog>
  );

  return { open: () => setShowCreateFolder(true), dialog };
}
