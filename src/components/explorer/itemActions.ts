import { open as openDialog, save } from "@tauri-apps/plugin-dialog";
import { downloadDir, join } from "@tauri-apps/api/path";
import i18n from "@/i18n";
import { prefixOf, useStore } from "@/store";
import { useTransfers } from "@/store/transfers";
import { s3, transfers, type DownloadSource } from "@/lib/s3";
import { notify } from "@/lib/notify";
import { friendlyError } from "@/lib/errors";
import { copyText, openExternal } from "@/lib/system";
import type { FileItem } from "@/types";

const SHARE_LINK_SECONDS = 3600;

function current() {
  const s = useStore.getState();
  const conn = s.connections.find((c) => c.id === s.selectedConnectionId);
  return conn && s.selectedBucket ? { conn, bucket: s.selectedBucket, prefix: prefixOf(s.path) } : null;
}

/** Queues a download and shows the transfers drawer. */
async function startDownload(label: string, sources: DownloadSource[]) {
  const at = current();
  if (!at || sources.length === 0) return;
  try {
    await transfers.download(at.conn, at.bucket, at.prefix, label, sources);
    useTransfers.getState().setOpen(true);
  } catch (err) {
    notify.error(i18n.t("transfers.startFailed"), friendlyError(err).details);
  }
}

/** The folder to save several items in; null if the user backed out. */
async function pickFolder(): Promise<string | null> {
  const picked = await openDialog({
    directory: true,
    multiple: false,
    title: i18n.t("transfers.saveWhere"),
    defaultPath: await downloadDir().catch(() => undefined),
  });
  return typeof picked === "string" ? picked : null;
}

/** Files go in the folder under their own name (numbered if taken); folders in a new folder. */
async function sourcesIn(dir: string, items: FileItem[]): Promise<DownloadSource[]> {
  return Promise.all(
    items.map(async (item): Promise<DownloadSource> =>
      item.kind === "folder"
        ? { type: "Folder", prefix: item.key, dest_dir: dir }
        : { type: "File", key: item.key, size: item.size ?? 0, dest: await join(dir, item.name), unique: true }
    )
  );
}

async function presign(item: FileItem): Promise<string | null> {
  const at = current();
  if (!at) return null;
  try {
    return await s3.getPresignedUrl(at.conn, at.bucket, item.key, SHARE_LINK_SECONDS);
  } catch (err) {
    notify.error(i18n.t("explorer.actions.linkFailed"), friendlyError(err).details);
    return null;
  }
}

/** Actions on one item, shared by the context menu, the row menu and the keyboard. */
export const itemActions = {
  open: (item: FileItem) => {
    const s = useStore.getState();
    if (item.kind === "folder") s.openFolder(item);
    else s.set({ selected: [item.key], detailsOpen: true });
  },
  openInBrowser: async (item: FileItem) => {
    const url = await presign(item);
    if (url) await openExternal(url);
  },
  copyLink: async (item: FileItem) => {
    const url = await presign(item);
    if (url) await copyText(url, i18n.t("explorer.actions.linkCopied"));
  },
  /** A file: asks where to save it. A folder: asks for the folder to save it in. */
  download: async (item: FileItem) => {
    if (item.kind === "folder") {
      const dir = await pickFolder();
      if (dir) await startDownload(item.name, await sourcesIn(dir, [item]));
      return;
    }
    const base = await downloadDir().catch(() => null);
    const dest = await save({
      title: i18n.t("transfers.saveWhere"),
      defaultPath: base ? await join(base, item.name) : item.name,
    });
    if (!dest) return;
    // The save dialog already asked before replacing a file.
    await startDownload(item.name, [{ type: "File", key: item.key, size: item.size ?? 0, dest, unique: false }]);
  },
  /** Everything selected, into one folder the user picks. */
  downloadSelection: async () => {
    const { selected, listing } = useStore.getState();
    const items = listing.items.filter((i) => selected.includes(i.key));
    if (items.length === 0) return;
    if (items.length === 1) return itemActions.download(items[0]);
    const dir = await pickFolder();
    if (!dir) return;
    await startDownload(i18n.t("transfers.items", { count: items.length }), await sourcesIn(dir, items));
  },
  copyKey: async (item: FileItem) => {
    await copyText(item.key, i18n.t("explorer.actions.keyCopied"));
  },
  /** Asks first; folders cannot be deleted yet (needs recursive delete, S3UB-15). */
  askDelete: (item: FileItem) => {
    if (item.kind !== "file") return;
    useStore.getState().set({ deleteTarget: item });
  },
  /**
   * The Delete key: acts on the selection, not just the focused item. Several
   * items or a folder need bulk/recursive delete (S3UB-15), so say why
   * instead of deleting only one of them.
   */
  deleteSelection: (focused: FileItem | undefined) => {
    const { selected, listing } = useStore.getState();
    if (selected.length > 1) return notify.info(i18n.t("explorer.actions.deleteManySoon"));
    const item = selected.length === 1 ? listing.items.find((i) => i.key === selected[0]) : focused;
    if (!item) return;
    if (item.kind === "folder") return notify.info(i18n.t("explorer.actions.deleteFolderSoon"));
    itemActions.askDelete(item);
  },
};
