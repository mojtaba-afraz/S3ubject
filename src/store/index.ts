import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  Connection,
  ConnectionStatus,
  Bucket,
  Screen,
  ViewMode,
  SortField,
  SortDir,
  Toast,
  FileItem,
  AccentColor,
  User,
} from "@/types";
import { DEFAULT_USER } from "@/lib/constants";
import { s3, credentials, holdS3CallsUntil } from "@/lib/s3";
import { formatBytes, formatDate } from "@/lib/format";

/** Keys that versions before S3UB-4 kept in localStorage, per connection id. */
type LegacySecrets = Record<string, { accessKey: string; secretKey: string }>;

interface AppState {
  // Onboarding
  onboarded: boolean;
  setOnboarded: (v: boolean) => void;

  // Nav
  screen: Screen;
  setScreen: (s: Screen) => void;

  // Connections (persisted)
  connections: Connection[];
  addConnection: (c: Connection) => void;
  removeConnection: (id: string) => void;
  updateConnectionStatus: (id: string, status: ConnectionStatus) => void;

  // Old keys not yet moved to the keychain (persisted only until they are)
  legacySecrets: LegacySecrets;

  // Buckets — keyed by connectionId, loaded on demand
  buckets: Record<string, Bucket[]>;
  bucketsLoading: Record<string, boolean>;
  setBuckets: (connId: string, buckets: Bucket[]) => void;
  loadBuckets: (connId: string) => Promise<void>;

  // Bucket / connection selection
  expandedConnections: Set<string>;
  toggleConnectionExpanded: (id: string) => void;
  selectedConnectionId: string | null;
  selectedBucketId: string | null;
  selectBucket: (connId: string, bucketId: string) => void;

  // File navigation
  path: string[];
  setPath: (p: string[]) => void;
  pushPath: (segment: string) => void;
  popPath: () => void;

  // Files — loaded from S3 when bucket/path changes
  files: FileItem[];
  filesLoading: boolean;
  filesError: string | null;
  loadFiles: () => Promise<void>;
  deleteFile: (s3Key: string) => Promise<void>;
  refreshFiles: () => Promise<void>;

  // File selection
  selectedFiles: Set<string>;
  setSelectedFiles: (ids: Set<string>) => void;
  toggleFileSelected: (id: string, multi: boolean) => void;

  // View (persisted)
  viewMode: ViewMode;
  setViewMode: (m: ViewMode) => void;
  sortField: SortField;
  sortDir: SortDir;
  setSort: (field: SortField) => void;

  // Search
  searchQuery: string;
  setSearchQuery: (q: string) => void;

  // Preview panel
  previewFile: FileItem | null;
  setPreviewFile: (f: FileItem | null) => void;

  // Modals
  showUpload: boolean;
  setShowUpload: (v: boolean) => void;
  showAddConnection: boolean;
  setShowAddConnection: (v: boolean) => void;
  showCommandPalette: boolean;
  setShowCommandPalette: (v: boolean) => void;
  showShortcuts: boolean;
  setShowShortcuts: (v: boolean) => void;
  showTweaks: boolean;
  setShowTweaks: (v: boolean) => void;
  showCreateBucket: boolean;
  setShowCreateBucket: (v: boolean) => void;
  showNewFolder: boolean;
  setShowNewFolder: (v: boolean) => void;

  // Drag-drop file paths staged before the upload modal mounts
  pendingDropPaths: string[];
  setPendingDropPaths: (paths: string[]) => void;

  // S3 write actions
  createBucket: (name: string) => Promise<void>;
  createFolder: (name: string) => Promise<void>;

  // Tour
  tourActive: boolean;
  tourStep: number;
  startTour: () => void;
  nextTourStep: () => void;
  endTour: () => void;

  // Toasts
  toasts: Toast[];
  addToast: (message: string, type?: Toast["type"]) => void;
  removeToast: (id: string) => void;

  // Accent (persisted)
  accentColor: AccentColor;
  setAccentColor: (c: AccentColor) => void;

  // User (persisted)
  user: User;
  updateUser: (patch: Partial<User>) => void;

  // Drag over
  dragOver: boolean;
  setDragOver: (v: boolean) => void;

  // Computed helpers
  currentFiles: () => FileItem[];
  currentBuckets: () => Bucket[];
}

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      // Onboarding
      onboarded: false,
      setOnboarded: (v) => set({ onboarded: v }),

      // Nav
      screen: "connections",
      setScreen: (screen) => set({ screen }),

      // Connections
      connections: [],
      addConnection: (c) =>
        set((s) => ({ connections: [...s.connections, c] })),
      removeConnection: (id) => {
        credentials.remove(id).catch((err) => {
          get().addToast(
            `Connection removed, but its keys could not be deleted from the keychain: ${String(err)}`,
            "error"
          );
        });
        set((s) => {
          const { [id]: _b, ...restBuckets } = s.buckets;
          const { [id]: _bl, ...restLoading } = s.bucketsLoading;
          const { [id]: _ls, ...restLegacy } = s.legacySecrets;
          const wasSelected = s.selectedConnectionId === id;
          return {
            connections: s.connections.filter((c) => c.id !== id),
            legacySecrets: restLegacy,
            buckets: restBuckets,
            bucketsLoading: restLoading,
            selectedConnectionId: wasSelected ? null : s.selectedConnectionId,
            selectedBucketId: wasSelected ? null : s.selectedBucketId,
            files: wasSelected ? [] : s.files,
          };
        });
      },
      updateConnectionStatus: (id, status) =>
        set((s) => ({
          connections: s.connections.map((c) =>
            c.id === id ? { ...c, status } : c
          ),
        })),

      legacySecrets: {},

      // Buckets
      buckets: {},
      bucketsLoading: {},
      setBuckets: (connId, buckets) =>
        set((s) => ({ buckets: { ...s.buckets, [connId]: buckets } })),

      loadBuckets: async (connId) => {
        const conn = get().connections.find((c) => c.id === connId);
        if (!conn) return;

        set((s) => ({
          bucketsLoading: { ...s.bucketsLoading, [connId]: true },
        }));

        try {
          const result = await s3.listBuckets(conn);
          const buckets: Bucket[] = result.map((b) => ({
            id: b.name,
            name: b.name,
            region: conn.region,
            size: "—",
            objects: 0,
            created: formatDate(b.creation_date),
            connectionId: connId,
          }));
          set((s) => ({
            buckets: { ...s.buckets, [connId]: buckets },
            bucketsLoading: { ...s.bucketsLoading, [connId]: false },
          }));
          get().updateConnectionStatus(connId, "connected");
        } catch {
          set((s) => ({
            bucketsLoading: { ...s.bucketsLoading, [connId]: false },
          }));
          get().updateConnectionStatus(connId, "error");
        }
      },

      // Bucket selection
      expandedConnections: new Set(),
      toggleConnectionExpanded: (id) => {
        set((s) => {
          const next = new Set(s.expandedConnections);
          next.has(id) ? next.delete(id) : next.add(id);
          return { expandedConnections: next };
        });
        // Lazy-load buckets when first expanding
        const { buckets, bucketsLoading } = get();
        if (!buckets[id] && !bucketsLoading[id]) {
          get().loadBuckets(id);
        }
      },
      selectedConnectionId: null,
      selectedBucketId: null,
      selectBucket: (connId, bucketId) => {
        set({
          selectedConnectionId: connId,
          selectedBucketId: bucketId,
          path: [],
          selectedFiles: new Set(),
          files: [],
          filesError: null,
        });
        get().loadFiles();
      },

      // File navigation
      path: [],
      setPath: (path) => {
        set({ path, selectedFiles: new Set() });
        get().loadFiles();
      },
      pushPath: (segment) => {
        set((s) => ({ path: [...s.path, segment], selectedFiles: new Set() }));
        get().loadFiles();
      },
      popPath: () => {
        set((s) => ({ path: s.path.slice(0, -1), selectedFiles: new Set() }));
        get().loadFiles();
      },

      // Files
      files: [],
      filesLoading: false,
      filesError: null,

      loadFiles: async () => {
        const s = get();
        const { selectedConnectionId, selectedBucketId, path } = s;
        if (!selectedConnectionId || !selectedBucketId) return;

        const conn = s.connections.find((c) => c.id === selectedConnectionId);
        if (!conn) return;

        const prefix = path.length > 0 ? path.join("/") + "/" : "";

        set({ filesLoading: true, filesError: null });

        try {
          const result = await s3.listObjects(
            conn,
            selectedBucketId,
            prefix || undefined
          );

          const folders: FileItem[] = result.prefixes.map((p) => {
            const folderName = p.slice(prefix.length).replace(/\/$/, "");
            return {
              id: p,
              name: folderName,
              type: "folder",
              size: "—",
              modified: "",
              count: 0,
              ext: "",
              s3Key: p,
            };
          });

          const files: FileItem[] = result.objects
            // skip directory placeholder objects (key === prefix, size 0)
            .filter((o) => o.key !== prefix && !o.key.endsWith("/"))
            .map((o) => {
              const name = o.key.slice(prefix.length);
              const parts = name.split(".");
              const ext = parts.length > 1 ? parts.pop()!.toLowerCase() : "";
              return {
                id: o.key,
                name,
                type: "file",
                size: formatBytes(o.size),
                modified: formatDate(o.last_modified),
                count: 0,
                ext,
                etag: o.e_tag?.replace(/"/g, ""),
                s3Key: o.key,
              };
            });

          set({ files: [...folders, ...files], filesLoading: false });
        } catch (error) {
          set({
            files: [],
            filesLoading: false,
            filesError: String(error),
          });
        }
      },

      deleteFile: async (s3Key) => {
        const s = get();
        const { selectedConnectionId, selectedBucketId } = s;
        if (!selectedConnectionId || !selectedBucketId) return;

        const conn = s.connections.find((c) => c.id === selectedConnectionId);
        if (!conn) return;

        await s3.deleteObject(conn, selectedBucketId, s3Key);

        set((state) => ({
          files: state.files.filter((f) => f.s3Key !== s3Key),
          selectedFiles: (() => {
            const next = new Set(state.selectedFiles);
            // Remove by id which equals s3Key
            next.delete(s3Key);
            return next;
          })(),
          previewFile:
            state.previewFile?.s3Key === s3Key ? null : state.previewFile,
        }));
      },

      refreshFiles: () => get().loadFiles(),

      // File selection
      selectedFiles: new Set(),
      setSelectedFiles: (selectedFiles) => set({ selectedFiles }),
      toggleFileSelected: (id, multi) =>
        set((s) => {
          if (multi) {
            const next = new Set(s.selectedFiles);
            next.has(id) ? next.delete(id) : next.add(id);
            return { selectedFiles: next };
          }
          return { selectedFiles: new Set([id]) };
        }),

      // View
      viewMode: "list",
      setViewMode: (viewMode) => set({ viewMode }),
      sortField: "name",
      sortDir: "asc",
      setSort: (field) =>
        set((s) => ({
          sortField: field,
          sortDir:
            s.sortField === field && s.sortDir === "asc" ? "desc" : "asc",
        })),

      // Search
      searchQuery: "",
      setSearchQuery: (searchQuery) => set({ searchQuery }),

      // Preview
      previewFile: null,
      setPreviewFile: (previewFile) => set({ previewFile }),

      // Modals
      showUpload: false,
      setShowUpload: (showUpload) => set({ showUpload }),
      showAddConnection: false,
      setShowAddConnection: (showAddConnection) => set({ showAddConnection }),
      showCommandPalette: false,
      setShowCommandPalette: (showCommandPalette) => set({ showCommandPalette }),
      showShortcuts: false,
      setShowShortcuts: (showShortcuts) => set({ showShortcuts }),
      showTweaks: false,
      setShowTweaks: (showTweaks) => set({ showTweaks }),
      showCreateBucket: false,
      setShowCreateBucket: (showCreateBucket) => set({ showCreateBucket }),
      showNewFolder: false,
      setShowNewFolder: (showNewFolder) => set({ showNewFolder }),

      pendingDropPaths: [],
      setPendingDropPaths: (pendingDropPaths) => set({ pendingDropPaths }),

      createBucket: async (name) => {
        const s = get();
        const conn = s.connections.find((c) => c.id === s.selectedConnectionId);
        if (!conn || !s.selectedConnectionId) return;
        await s3.createBucket(conn, name);
        await get().loadBuckets(s.selectedConnectionId);
        get().addToast(`Bucket "${name}" created`);
      },

      createFolder: async (name) => {
        const s = get();
        const { selectedConnectionId, selectedBucketId, path } = s;
        if (!selectedConnectionId || !selectedBucketId) return;
        const conn = s.connections.find((c) => c.id === selectedConnectionId);
        if (!conn) return;
        const key = path.length > 0 ? `${path.join("/")}/${name}` : name;
        await s3.createFolder(conn, selectedBucketId, key);
        await get().refreshFiles();
        get().addToast(`Folder "${name}" created`);
      },

      // Tour
      tourActive: false,
      tourStep: 0,
      startTour: () => set({ tourActive: true, tourStep: 0 }),
      nextTourStep: () =>
        set((s) => {
          if (s.tourStep >= 4) return { tourActive: false, tourStep: 0 };
          return { tourStep: s.tourStep + 1 };
        }),
      endTour: () => set({ tourActive: false, tourStep: 0 }),

      // Toasts
      toasts: [],
      addToast: (message, type = "success") =>
        set((s) => ({
          toasts: [
            ...s.toasts,
            { id: Date.now().toString(), message, type },
          ],
        })),
      removeToast: (id) =>
        set((s) => ({
          toasts: s.toasts.filter((t) => t.id !== id),
        })),

      // Accent
      accentColor: "cobalt",
      setAccentColor: (accentColor) => set({ accentColor }),

      // User
      user: DEFAULT_USER,
      updateUser: (patch) =>
        set((s) => ({ user: { ...s.user, ...patch } })),

      // Drag over
      dragOver: false,
      setDragOver: (dragOver) => set({ dragOver }),

      // Computed
      currentFiles: () => get().files,
      currentBuckets: () => {
        const s = get();
        return s.buckets[s.selectedConnectionId ?? ""] ?? [];
      },
    }),
    {
      name: "s3ubject-storage",
      // 1: keys moved out of localStorage into the system keychain (S3UB-4).
      // The keys are pulled out of stored connections in `merge`, which runs
      // on every load whatever the stored version; `migrate` only has to
      // exist so that version-0 state is kept rather than dropped.
      version: 1,
      migrate: (persisted) => persisted as AppState,
      merge: (persisted, current) => {
        const state = (persisted ?? {}) as Partial<AppState> & { connections?: unknown };
        const { connections, secrets } = splitSecrets(state.connections ?? current.connections);
        return {
          ...current,
          ...state,
          connections,
          legacySecrets: { ...(state.legacySecrets ?? {}), ...secrets },
        };
      },
      partialize: (state) => ({
        onboarded: state.onboarded,
        accentColor: state.accentColor,
        viewMode: state.viewMode,
        // Strip keys even if one slipped into a connection object.
        connections: splitSecrets(state.connections).connections,
        legacySecrets: state.legacySecrets,
        user: state.user,
        selectedConnectionId: state.selectedConnectionId,
        selectedBucketId: state.selectedBucketId,
      }),
      // Hydration from localStorage runs while `create` is still running, so
      // `useStore` is not assigned yet: start the move on the next microtask,
      // but hold S3 calls right away so none runs before the keys are moved.
      onRehydrateStorage: () => () => {
        holdS3CallsUntil(Promise.resolve().then(moveLegacySecretsToKeychain));
      },
    }
  )
);

/** Separates any accessKey/secretKey fields from stored connection objects. */
function splitSecrets(stored: unknown): { connections: Connection[]; secrets: LegacySecrets } {
  const secrets: LegacySecrets = {};
  if (!Array.isArray(stored)) return { connections: [], secrets };
  const connections = stored.map((raw) => {
    const { accessKey, secretKey, ...conn } = raw as Connection & {
      accessKey?: unknown;
      secretKey?: unknown;
    };
    if (typeof accessKey === "string" && typeof secretKey === "string" && accessKey && secretKey) {
      secrets[conn.id] = { accessKey, secretKey };
    }
    return conn;
  });
  return { connections, secrets };
}

/**
 * Moves keys kept by older versions into the keychain. A key is dropped
 * from localStorage only once the keychain has it, so a failure loses
 * nothing: it is retried at the next start. Never rejects.
 */
async function moveLegacySecretsToKeychain(): Promise<void> {
  const pending = Object.entries(useStore.getState().legacySecrets);
  if (pending.length === 0) return;

  const known = new Set(useStore.getState().connections.map((c) => c.id));
  const done: string[] = [];
  let firstError: unknown = null;

  for (const [id, keys] of pending) {
    if (!known.has(id)) {
      done.push(id);
      continue;
    }
    try {
      await credentials.save(id, keys.accessKey, keys.secretKey);
      done.push(id);
    } catch (err) {
      firstError ??= err;
    }
  }

  useStore.setState((s) => {
    const rest = { ...s.legacySecrets };
    for (const id of done) delete rest[id];
    return { legacySecrets: rest };
  });

  if (firstError !== null) {
    useStore.getState().addToast(
      `Could not move saved keys to the system keychain: ${String(firstError)}. ` +
        "They stay where they were and the move is tried again at the next start.",
      "error"
    );
  }
}
