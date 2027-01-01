import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  AccentColor,
  Bucket,
  Connection,
  ConnectionState,
  FileItem,
  Language,
  Screen,
  SortDir,
  SortField,
  ThemeMode,
  ViewMode,
} from "@/types";
import { s3, credentials, holdS3CallsUntil, type ListObjectsResult } from "@/lib/s3";
import { parseTime } from "@/lib/format";
import { friendlyError } from "@/lib/errors";
import { notify } from "@/lib/notify";
import i18n from "@/i18n";

/** Keys that versions before S3UB-4 kept in localStorage, per connection id. */
type LegacySecrets = Record<string, { accessKey: string; secretKey: string }>;

export type ConnectionDialog = { mode: "add" } | { mode: "edit"; connectionId: string } | null;

interface Listing {
  items: FileItem[];
  /** Set when the server has more items than were loaded. */
  nextToken: string | null;
  loading: boolean;
  loadingMore: boolean;
  /** As thrown: friendlyError() turns it into words. */
  error: unknown;
  /** "Load more" failed: shown next to the button. */
  loadMoreError?: unknown;
}

const EMPTY_LISTING: Listing = { items: [], nextToken: null, loading: false, loadingMore: false, error: null };

interface AppState {
  // ── Persisted ────────────────────────────────────────────────
  onboarded: boolean;
  /** Settings → "Show it again": show the welcome screen at the next start. */
  welcomeNextStart: boolean;
  /**
   * Buckets opened by name, per connection: for keys that can't list
   * buckets, these are the only way back in.
   */
  manualBuckets: Record<string, string[]>;
  connections: Connection[];
  legacySecrets: LegacySecrets;
  theme: ThemeMode;
  accent: AccentColor;
  language: Language;
  viewMode: ViewMode;
  /** Transfers that run at once (1–8), sent to the Rust side. */
  transferConcurrency: number;
  selectedConnectionId: string | null;
  selectedBucket: string | null;

  // ── Session ──────────────────────────────────────────────────
  screen: Screen;
  connectionState: Record<string, ConnectionState>;
  buckets: Record<string, Bucket[]>;
  expanded: Record<string, boolean>;
  path: string[];
  listing: Listing;
  sortField: SortField;
  sortDir: SortDir;
  search: string;
  selected: string[];
  /** The details panel is shown (it describes the selected item). */
  detailsOpen: boolean;

  // Dialogs
  connectionDialog: ConnectionDialog;
  createBucketFor: string | null;
  showNewFolder: boolean;
  showUpload: boolean;
  showPalette: boolean;
  showShortcuts: boolean;
  deleteTarget: FileItem | null;
  removeConnectionTarget: string | null;
  pendingDropPaths: string[];
  dragOver: boolean;
  tourStep: number | null;

  // ── Actions ──────────────────────────────────────────────────
  set: (patch: Partial<AppState>) => void;

  saveConnection: (conn: Connection) => void;
  removeConnection: (id: string) => Promise<void>;
  rememberBucket: (connId: string, name: string) => void;
  forgetBucket: (connId: string, name: string) => void;
  loadBuckets: (connId: string) => Promise<boolean>;
  toggleExpanded: (connId: string) => void;
  createBucket: (connId: string, name: string) => Promise<void>;

  openBucket: (connId: string, bucket: string) => void;
  /** Back to the connection's bucket list. */
  closeBucket: () => void;
  goToPath: (path: string[]) => void;
  openFolder: (item: FileItem) => void;
  goUp: () => void;
  loadFiles: () => Promise<void>;
  loadMore: () => Promise<void>;
  createFolder: (name: string) => Promise<void>;
  deleteFile: (item: FileItem) => Promise<void>;

  setSort: (field: SortField) => void;
  select: (keys: string[]) => void;
}

function toItems(result: ListObjectsResult, prefix: string): FileItem[] {
  const folders: FileItem[] = result.prefixes.map((p) => ({
    key: p,
    name: p.slice(prefix.length).replace(/\/$/, ""),
    kind: "folder",
    size: null,
    modified: null,
    ext: "",
  }));
  const files: FileItem[] = result.objects
    // Folder placeholder objects (the prefix itself, or a "x/" key) are not files.
    .filter((o) => o.key !== prefix && !o.key.endsWith("/"))
    .map((o) => {
      const name = o.key.slice(prefix.length);
      const dot = name.lastIndexOf(".");
      return {
        key: o.key,
        name,
        kind: "file",
        size: o.size,
        modified: parseTime(o.last_modified),
        ext: dot > 0 ? name.slice(dot + 1).toLowerCase() : "",
        etag: o.e_tag?.replace(/"/g, ""),
        storageClass: o.storage_class ?? undefined,
      };
    });
  return [...folders, ...files];
}

export function prefixOf(path: string[]): string {
  return path.length ? path.join("/") + "/" : "";
}

/** Each listing request gets a number; late answers for an old folder are dropped. */
let listingRequest = 0;

export const useStore = create<AppState>()(
  persist(
    (set, get) => {
      const conn = (id: string | null) => get().connections.find((c) => c.id === id);

      /** Clears everything that belongs to the folder being left. */
      const leaveFolder = (patch: Partial<AppState>) => set({ ...patch, listing: EMPTY_LISTING, selected: [], search: "" });

      return {
        onboarded: false,
        welcomeNextStart: false,
        manualBuckets: {},
        connections: [],
        legacySecrets: {},
        theme: "system",
        accent: "cobalt",
        language: "en",
        viewMode: "list",
        transferConcurrency: 3,
        selectedConnectionId: null,
        selectedBucket: null,

        screen: "explorer",
        connectionState: {},
        buckets: {},
        expanded: {},
        path: [],
        listing: EMPTY_LISTING,
        sortField: "name",
        sortDir: "asc",
        search: "",
        selected: [],
        detailsOpen: false,

        connectionDialog: null,
        createBucketFor: null,
        showNewFolder: false,
        showUpload: false,
        showPalette: false,
        showShortcuts: false,
        deleteTarget: null,
        removeConnectionTarget: null,
        pendingDropPaths: [],
        dragOver: false,
        tourStep: null,

        set: (patch) => set(patch),

        saveConnection: (c) =>
          set((s) => {
            const exists = s.connections.some((x) => x.id === c.id);
            return {
              connections: exists ? s.connections.map((x) => (x.id === c.id ? c : x)) : [...s.connections, c],
              expanded: { ...s.expanded, [c.id]: true },
            };
          }),

        rememberBucket: (connId, name) =>
          set((s) => {
            const list = s.manualBuckets[connId] ?? [];
            if (list.includes(name)) return {};
            return { manualBuckets: { ...s.manualBuckets, [connId]: [...list, name].sort() } };
          }),

        forgetBucket: (connId, name) =>
          set((s) => ({
            manualBuckets: { ...s.manualBuckets, [connId]: (s.manualBuckets[connId] ?? []).filter((b) => b !== name) },
          })),

        removeConnection: async (id) => {
          try {
            await credentials.remove(id);
          } catch (err) {
            notify.error(i18n.t("connections.removeKeysFailed"), friendlyError(err).details);
          }
          set((s) => {
            const { [id]: _b, ...buckets } = s.buckets;
            const { [id]: _c, ...connectionState } = s.connectionState;
            const { [id]: _l, ...legacySecrets } = s.legacySecrets;
            const { [id]: _m, ...manualBuckets } = s.manualBuckets;
            const wasOpen = s.selectedConnectionId === id;
            return {
              connections: s.connections.filter((c) => c.id !== id),
              buckets,
              connectionState,
              legacySecrets,
              manualBuckets,
              ...(wasOpen ? { selectedConnectionId: null, selectedBucket: null, path: [], listing: EMPTY_LISTING, selected: [] } : {}),
            };
          });
        },

        loadBuckets: async (connId) => {
          const c = conn(connId);
          if (!c) return false;
          set((s) => ({ connectionState: { ...s.connectionState, [connId]: { status: "loading" } } }));
          try {
            const result = await s3.listBuckets(c);
            const buckets = result
              .map((b) => ({ name: b.name, created: parseTime(b.creation_date), connectionId: connId }))
              .sort((a, b) => a.name.localeCompare(b.name));
            set((s) => ({
              buckets: { ...s.buckets, [connId]: buckets },
              connectionState: { ...s.connectionState, [connId]: { status: "connected" } },
            }));
            return true;
          } catch (err) {
            set((s) => ({
              connectionState: { ...s.connectionState, [connId]: { status: "error", error: err } },
            }));
            return false;
          }
        },

        toggleExpanded: (connId) => {
          const open = !get().expanded[connId];
          set((s) => ({ expanded: { ...s.expanded, [connId]: open } }));
          if (open && !get().buckets[connId] && get().connectionState[connId]?.status !== "loading") {
            void get().loadBuckets(connId);
          }
        },

        createBucket: async (connId, name) => {
          const c = conn(connId);
          if (!c) return;
          await s3.createBucket(c, name);
          await get().loadBuckets(connId);
          notify.success(i18n.t("dialogs.createBucket.done", { name }));
        },

        openBucket: (connId, bucket) => {
          leaveFolder({
            selectedConnectionId: connId,
            selectedBucket: bucket,
            path: [],
            screen: "explorer",
            expanded: { ...get().expanded, [connId]: true },
          });
          void get().loadFiles();
        },

        closeBucket: () => {
          listingRequest++;
          leaveFolder({ selectedBucket: null, path: [] });
        },

        goToPath: (path) => {
          leaveFolder({ path });
          void get().loadFiles();
        },

        openFolder: (item) => {
          if (item.kind !== "folder") return;
          get().goToPath([...get().path, item.name]);
        },

        goUp: () => {
          const { path } = get();
          if (path.length) get().goToPath(path.slice(0, -1));
        },

        loadFiles: async () => {
          const { selectedConnectionId, selectedBucket, path } = get();
          const c = conn(selectedConnectionId);
          if (!c || !selectedBucket) return;
          const request = ++listingRequest;
          const prefix = prefixOf(path);
          set({ listing: { ...EMPTY_LISTING, items: get().listing.items, loading: true } });
          try {
            const result = await s3.listObjects(c, selectedBucket, prefix || undefined);
            if (request !== listingRequest) return;
            set({
              listing: { ...EMPTY_LISTING, items: toItems(result, prefix), nextToken: result.continuation_token ?? null },
            });
          } catch (err) {
            if (request !== listingRequest) return;
            set({ listing: { ...EMPTY_LISTING, error: err } });
          }
        },

        loadMore: async () => {
          const { selectedConnectionId, selectedBucket, path, listing } = get();
          const c = conn(selectedConnectionId);
          if (!c || !selectedBucket || !listing.nextToken || listing.loadingMore) return;
          const request = listingRequest;
          const prefix = prefixOf(path);
          set({ listing: { ...listing, loadingMore: true, loadMoreError: null } });
          try {
            const result = await s3.listObjects(c, selectedBucket, prefix || undefined, listing.nextToken);
            if (request !== listingRequest) return;
            const seen = new Set(get().listing.items.map((i) => i.key));
            const more = toItems(result, prefix).filter((i) => !seen.has(i.key));
            set((s) => ({
              listing: {
                ...s.listing,
                items: [...s.listing.items, ...more],
                nextToken: result.continuation_token ?? null,
                loadingMore: false,
              },
            }));
          } catch (err) {
            if (request !== listingRequest) return;
            set((s) => ({ listing: { ...s.listing, loadingMore: false, loadMoreError: err } }));
          }
        },

        createFolder: async (name) => {
          const { selectedConnectionId, selectedBucket, path } = get();
          const c = conn(selectedConnectionId);
          if (!c || !selectedBucket) return;
          await s3.createFolder(c, selectedBucket, prefixOf(path) + name);
          await get().loadFiles();
          notify.success(i18n.t("dialogs.newFolder.done", { name }));
        },

        /** Files only: deleting a folder needs a recursive delete (S3UB-15). */
        deleteFile: async (item) => {
          const { selectedConnectionId, selectedBucket } = get();
          const c = conn(selectedConnectionId);
          if (!c || !selectedBucket || item.kind !== "file") return;
          await s3.deleteObject(c, selectedBucket, item.key);
          set((s) => ({
            listing: { ...s.listing, items: s.listing.items.filter((f) => f.key !== item.key) },
            selected: s.selected.filter((k) => k !== item.key),
          }));
        },

        setSort: (field) => set((s) => ({ sortField: field, sortDir: s.sortField === field && s.sortDir === "asc" ? "desc" : "asc" })),
        select: (selected) => set({ selected }),
      };
    },
    {
      name: "s3ubject-storage",
      // 1: keys moved out of localStorage into the system keychain (S3UB-4).
      // 2: redesign (S3UB-34..41): accentColor → accent, theme added, Account removed.
      // The keys are pulled out of stored connections in `merge`, which runs
      // on every load whatever the stored version.
      version: 2,
      migrate: (persisted, version) => {
        const state = (persisted ?? {}) as Record<string, unknown>;
        if (version < 2) {
          state.accent = state.accentColor ?? "cobalt";
          state.selectedBucket = state.selectedBucketId ?? null;
          delete state.accentColor;
          delete state.selectedBucketId;
          delete state.user;
        }
        return state as unknown as AppState;
      },
      merge: (persisted, current) => {
        const state = (persisted ?? {}) as Partial<AppState> & { connections?: unknown };
        const { connections, secrets } = splitSecrets(state.connections ?? current.connections);
        return {
          ...current,
          ...state,
          connections,
          legacySecrets: { ...(state.legacySecrets ?? {}), ...secrets },
          // Settings → "Show it again" takes effect at this start, as it says.
          ...(state.welcomeNextStart ? { onboarded: false, welcomeNextStart: false } : {}),
        };
      },
      partialize: (s) => ({
        onboarded: s.onboarded,
        welcomeNextStart: !!s.welcomeNextStart,
        manualBuckets: s.manualBuckets,
        connections: s.connections.map(({ id, name, provider, region, endpoint, capacity }): Connection => ({
          id,
          name,
          provider,
          region,
          endpoint,
          ...(capacity ? { capacity } : {}),
        })),
        legacySecrets: s.legacySecrets,
        theme: s.theme,
        accent: s.accent,
        language: s.language,
        viewMode: s.viewMode,
        transferConcurrency: s.transferConcurrency,
        selectedConnectionId: s.selectedConnectionId,
        selectedBucket: s.selectedBucket,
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
    const { accessKey, secretKey, ...conn } = raw as Connection & { accessKey?: unknown; secretKey?: unknown };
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
    notify.error(i18n.t("errors.migrateKeys"), friendlyError(firstError).details, { persistent: true });
  }
}

/** Items of the current folder after search and sort (folders first). */
export function visibleItems(s: Pick<AppState, "listing" | "search" | "sortField" | "sortDir">): FileItem[] {
  const q = s.search.trim().toLocaleLowerCase();
  const items = q ? s.listing.items.filter((i) => i.name.toLocaleLowerCase().includes(q)) : s.listing.items.slice();
  const dir = s.sortDir === "asc" ? 1 : -1;
  const collator = new Intl.Collator(i18n.language, { numeric: true, sensitivity: "base" });
  return items.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
    let cmp = 0;
    if (s.sortField === "size") cmp = (a.size ?? -1) - (b.size ?? -1);
    else if (s.sortField === "modified") cmp = (a.modified ?? 0) - (b.modified ?? 0);
    if (cmp === 0) cmp = collator.compare(a.name, b.name);
    return cmp * dir;
  });
}
