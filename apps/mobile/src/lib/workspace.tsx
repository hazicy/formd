import AsyncStorage from "@react-native-async-storage/async-storage";
import { AuthSessionStore, FormdApi } from "@formd/client";
import type { CommentInboxItem } from "@formd/shared";
import {
  toPresenceUser,
  type DocumentMeta,
  type Folder,
  type PresenceUser,
  type User,
} from "@formd/shared";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Alert } from "react-native";
import { AuthScreen } from "../features/auth/AuthScreen";
import { createAsyncStoragePersistence } from "./persistence";

const mobilePersistence = createAsyncStoragePersistence();

interface WorkspaceValue {
  apiUrl: string;
  client: FormdApi;
  docs: DocumentMeta[];
  folders: Folder[];
  loading: boolean;
  refresh: () => Promise<void>;
  favoriteIds: ReadonlySet<string>;
  toggleFavorite: (docId: string) => void;
  profile: PresenceUser;
  updateProfile: (next: PresenceUser) => void;
  inboxItems: CommentInboxItem[];
  inboxLoading: boolean;
  loadInbox: (userName: string) => void;
  createDocument: (folderId: string | null) => Promise<DocumentMeta | null>;
  createFolder: (name: string) => Promise<Folder | null>;
  deleteFolder: (id: string) => Promise<boolean>;
  renameDocument: (id: string, title: string) => Promise<void>;
  deleteDocument: (id: string) => Promise<boolean>;
}

const WorkspaceContext = createContext<WorkspaceValue | null>(null);

export function useWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("useWorkspace must be used inside WorkspaceProvider");

  return value;
}

/**
 * App-wide data layer. It lives above the navigation stack so every screen
 * reads one shared copy of documents/folders instead of each route owning its
 * own state and re-fetching on mount.
 */
export function WorkspaceProvider({ apiUrl, children }: { apiUrl: string; children: ReactNode }) {
  const authStore = useMemo(
    () =>
      new AuthSessionStore({
        getBaseUrl: () => apiUrl,
        storage: {
          getToken: async () => (await AsyncStorage.getItem("formd.authToken")) ?? undefined,
          setToken: async (next) => {
            if (next) await AsyncStorage.setItem("formd.authToken", next);
            else await AsyncStorage.removeItem("formd.authToken");
          },
          getUser: async () => {
            const raw = await AsyncStorage.getItem("formd.authUser");
            if (!raw) return undefined;

            try {
              return JSON.parse(raw) as User;
            } catch {
              return undefined;
            }
          },
          setUser: async (next) => {
            if (next) await AsyncStorage.setItem("formd.authUser", JSON.stringify(next));
            else await AsyncStorage.removeItem("formd.authUser");
          },
        },
      }),
    [apiUrl],
  );

  const [token, setToken] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const signOut = useCallback(() => {
    void authStore.signOut();
  }, [authStore]);

  const profile = useMemo<PresenceUser | null>(
    () => (authUser ? toPresenceUser(authUser, "mobile") : null),
    [authUser],
  );

  const client = useMemo(
    () =>
      new FormdApi(apiUrl, {
        user: profile ?? undefined,
        token: token ?? undefined,
        persistence: mobilePersistence,
        onUnauthorized: signOut,
      }),
    [apiUrl, profile, signOut, token],
  );
  const [docs, setDocuments] = useState<DocumentMeta[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [loading, setLoading] = useState(true);
  const [inboxItems, setInboxItems] = useState<CommentInboxItem[]>([]);
  const [inboxLoading, setInboxLoading] = useState(false);

  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    const sync = () => {
      if (!mounted.current) return;
      setToken(authStore.getToken() ?? null);
      setAuthUser(authStore.getUser() ?? null);
    };

    const unsubscribe = authStore.subscribe(sync);
    void authStore.init().then(() => {
      sync();
      if (mounted.current) setAuthReady(true);
    });

    return unsubscribe;
  }, [authStore]);

  useEffect(() => {
    if (!authReady || !token) return;
    void authStore.fetchSessionUser();
  }, [apiUrl, authReady, authStore, token]);

  const favoriteIds = useMemo(
    () => new Set(docs.filter((doc) => doc.isFavorited).map((doc) => doc.id)),
    [docs],
  );

  const updateProfile = useCallback(
    (next: PresenceUser) => {
      setAuthUser((prev) => (prev ? { ...prev, name: next.name, avatarColor: next.color } : prev));
      if (!token) return;
      const baseUrl = apiUrl.replace(/\/$/, "");
      void fetch(`${baseUrl}/api/auth/update-user`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name: next.name, avatarColor: next.color }),
      }).catch(() => {});
    },
    [apiUrl, token],
  );

  const toggleFavorite = useCallback(
    (docId: string) => {
      const target = docs.find((doc) => doc.id === docId);
      if (!target) return;
      const next = !target.isFavorited;
      setDocuments((prev) =>
        prev.map((doc) => (doc.id === docId ? { ...doc, isFavorited: next } : doc)),
      );
      void client.documents.favorite(docId, next).then((updated) => {
        if (mounted.current) {
          setDocuments((prev) => prev.map((doc) => (doc.id === docId ? updated : doc)));
        }
      });
    },
    [client, docs],
  );

  const fetchAll = useCallback(() => {
    return Promise.all([client.documents.list(), client.folders.list().catch(() => [] as Folder[])])
      .then(([docList, folderList]) => {
        if (!mounted.current) return;
        setDocuments(docList);
        setFolders(folderList);
      })
      .catch((error) => {
        if (mounted.current)
          Alert.alert(
            "连接失败",
            `${String(error)}
API: ${apiUrl}`,
          );
      })
      .finally(() => {
        if (mounted.current) setLoading(false);
      });
  }, [apiUrl, client]);

  const refresh = useCallback(async () => {
    setLoading(true);
    await fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    if (!token) return;
    void fetchAll();
  }, [fetchAll, token]);

  const loadInbox = useCallback(
    (userName: string) => {
      const trimmed = userName.trim();
      if (!trimmed) return;
      setInboxLoading(true);
      void client.documents
        .commentInbox()
        .then((items) => {
          if (mounted.current) setInboxItems(items);
        })
        .catch(() => {
          // Non-fatal: keep previous inbox state when offline
        })
        .finally(() => {
          if (mounted.current) setInboxLoading(false);
        });
    },
    [client],
  );

  // Keep the avatar badge fresh without showing the loading state.
  useEffect(() => {
    const trimmed = profile?.name.trim() ?? "";
    if (!trimmed) return;
    let cancelled = false;
    void client.documents
      .commentInbox()
      .then((items) => {
        if (!cancelled && mounted.current) setInboxItems(items);
      })
      .catch(() => {
        // Non-fatal
      });

    return () => {
      cancelled = true;
    };
  }, [client, profile?.name]);

  const createDocument = useCallback(
    async (folderId: string | null) => {
      try {
        const created = await client.documents.create("未命名文档", "", folderId);
        if (mounted.current) setDocuments((prev) => [created, ...prev]);

        return created;
      } catch (error) {
        Alert.alert("创建失败", String(error));

        return null;
      }
    },
    [client],
  );

  const createFolder = useCallback(
    async (name: string) => {
      try {
        const created = await client.folders.create(name);
        if (mounted.current) setFolders((prev) => [...prev, created]);

        return created;
      } catch (error) {
        Alert.alert("创建文件夹失败", String(error));

        return null;
      }
    },
    [client],
  );

  const deleteFolder = useCallback(
    async (id: string) => {
      try {
        await client.folders.delete(id);
        void refresh();

        return true;
      } catch (error) {
        Alert.alert("删除失败", String(error));

        return false;
      }
    },
    [client, refresh],
  );

  const renameDocument = useCallback(
    async (id: string, title: string) => {
      try {
        const updated = await client.documents.rename(id, title);
        if (mounted.current)
          setDocuments((prev) => prev.map((entry) => (entry.id === updated.id ? updated : entry)));
      } catch (error) {
        Alert.alert("保存失败", String(error));
      }
    },
    [client],
  );

  const deleteDocument = useCallback(
    async (id: string) => {
      try {
        await client.documents.delete(id);
        if (mounted.current) setDocuments((prev) => prev.filter((entry) => entry.id !== id));

        return true;
      } catch (error) {
        Alert.alert("删除失败", String(error));

        return false;
      }
    },
    [client],
  );

  const value = useMemo<WorkspaceValue>(
    () => ({
      apiUrl,
      client,
      docs,
      folders,
      loading,
      refresh,
      favoriteIds,
      toggleFavorite,
      profile: profile!,
      updateProfile,
      inboxItems,
      inboxLoading,
      loadInbox,
      createDocument,
      createFolder,
      deleteFolder,
      renameDocument,
      deleteDocument,
    }),
    [
      apiUrl,
      client,
      docs,
      folders,
      loading,
      refresh,
      favoriteIds,
      toggleFavorite,
      profile,
      updateProfile,
      inboxItems,
      inboxLoading,
      loadInbox,
      createDocument,
      createFolder,
      deleteFolder,
      renameDocument,
      deleteDocument,
    ],
  );

  if (!authReady) {
    return null;
  }

  if (!token) {
    return (
      <AuthScreen
        apiUrl={apiUrl}
        onAuthenticated={(nextToken) => {
          void authStore.setToken(nextToken);
        }}
      />
    );
  }

  if (!profile) {
    return null;
  }

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}
