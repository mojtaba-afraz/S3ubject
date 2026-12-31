import i18n from "@/i18n";
import { useStore } from "@/store";
import { s3 } from "@/lib/s3";
import { notify } from "@/lib/notify";
import { friendlyError } from "@/lib/errors";
import { copyText, openExternal } from "@/lib/system";
import type { FileItem } from "@/types";

const SHARE_LINK_SECONDS = 3600;

function current() {
  const s = useStore.getState();
  const conn = s.connections.find((c) => c.id === s.selectedConnectionId);
  return conn && s.selectedBucket ? { conn, bucket: s.selectedBucket } : null;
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
