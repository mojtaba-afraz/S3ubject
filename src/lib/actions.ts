import type { Screen } from "@/types";
import { useStore } from "@/store";

/**
 * App commands shared by the toolbar, the command palette, menus and
 * keyboard shortcuts, so each works the same way everywhere.
 */
const st = () => useStore.getState();

export const SEARCH_INPUT_ID = "explorer-search";

export const actions = {
  /** Explorer actions need an open bucket. */
  hasBucket: () => !!(st().selectedConnectionId && st().selectedBucket),

  upload: () => {
    if (!actions.hasBucket()) return;
    st().set({ screen: "explorer", showUpload: true });
  },
  newFolder: () => {
    if (!actions.hasBucket()) return;
    st().set({ screen: "explorer", showNewFolder: true });
  },
  refresh: () => {
    const s = st();
    if (s.screen === "explorer" && actions.hasBucket()) void s.loadFiles();
    else if (s.screen === "connections") s.connections.forEach((c) => void s.loadBuckets(c.id));
  },
  addConnection: () => st().set({ connectionDialog: { mode: "add" } }),
  editConnection: (connectionId: string) => st().set({ connectionDialog: { mode: "edit", connectionId } }),
  removeConnection: (connectionId: string) => st().set({ removeConnectionTarget: connectionId }),
  newBucket: (connectionId?: string) => {
    const id = connectionId ?? st().selectedConnectionId ?? st().connections[0]?.id;
    if (id) st().set({ createBucketFor: id });
  },
  focusSearch: () => {
    if (!actions.hasBucket()) return;
    st().set({ screen: "explorer" });
    requestAnimationFrame(() => document.getElementById(SEARCH_INPUT_ID)?.focus());
  },
  setView: (viewMode: "list" | "grid") => st().set({ viewMode }),
  palette: () => st().set({ showPalette: true }),
  shortcuts: () => st().set({ showShortcuts: true }),
  go: (screen: Screen) => st().set({ screen }),
};
