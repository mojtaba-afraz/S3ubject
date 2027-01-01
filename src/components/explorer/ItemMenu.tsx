import { useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Copy, Download, ExternalLink, FolderOpen, Info, Link2, Trash2 } from "lucide-react";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu";
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { useStore } from "@/store";
import { itemActions } from "./itemActions";
import type { FileItem } from "@/types";

type Entry = { id: string; icon: ReactNode; label: string; run: () => void; destructive?: boolean; disabled?: boolean } | "sep";

function useEntries(item: FileItem): Entry[] {
  const { t } = useTranslation();
  // Right-click inside a multi-selection keeps it; delete would only hit one item.
  const many = useStore((s) => s.selected.length > 1 && s.selected.includes(item.key));
  const count = useStore((s) => s.selected.length);
  const manyDelete: Entry = { id: "del", icon: <Trash2 />, label: t("explorer.actions.deleteManySoon"), run: () => {}, disabled: true };
  const download: Entry = many
    ? {
        id: "download",
        icon: <Download />,
        label: `${t("transfers.downloadMany", { count })}…`,
        run: () => void itemActions.downloadSelection(),
      }
    : { id: "download", icon: <Download />, label: `${t("transfers.downloadOne")}…`, run: () => void itemActions.download(item) };
  if (item.kind === "folder") {
    return [
      { id: "open", icon: <FolderOpen />, label: t("explorer.actions.open"), run: () => itemActions.open(item) },
      download,
      { id: "key", icon: <Copy />, label: t("explorer.actions.copyKey"), run: () => void itemActions.copyKey(item) },
      "sep",
      many ? manyDelete : { id: "del", icon: <Trash2 />, label: t("explorer.actions.deleteFolderSoon"), run: () => {}, disabled: true },
    ];
  }
  return [
    { id: "details", icon: <Info />, label: t("explorer.actions.details"), run: () => itemActions.open(item) },
    download,
    { id: "browser", icon: <ExternalLink />, label: t("explorer.actions.openInBrowser"), run: () => void itemActions.openInBrowser(item) },
    { id: "link", icon: <Link2 />, label: t("explorer.actions.copyLink"), run: () => void itemActions.copyLink(item) },
    { id: "key", icon: <Copy />, label: t("explorer.actions.copyKey"), run: () => void itemActions.copyKey(item) },
    "sep",
    many
      ? manyDelete
      : {
          id: "del",
          icon: <Trash2 />,
          label: `${t("explorer.actions.delete")}…`,
          run: () => itemActions.askDelete(item),
          destructive: true,
        },
  ];
}

/** Right-click (or the menu key / Shift+F10) on a row or tile. */
export function ItemContextMenu({ item, children, onOpen }: { item: FileItem; children: ReactNode; onOpen?: () => void }) {
  const entries = useEntries(item);
  // Radix leaves focus on the page when a context menu closes; put it back.
  const returnTo = useRef<HTMLElement | null>(null);
  return (
    <ContextMenu
      onOpenChange={(open) => {
        if (!open) return;
        returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        onOpen?.();
      }}
    >
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent
        className="w-56"
        onCloseAutoFocus={(e) => {
          if (!returnTo.current?.isConnected) return;
          e.preventDefault();
          returnTo.current.focus({ preventScroll: true });
        }}
      >
        {entries.map((e, i) =>
          e === "sep" ? (
            <ContextMenuSeparator key={i} />
          ) : (
            <ContextMenuItem key={e.id} onSelect={e.run} disabled={e.disabled} variant={e.destructive ? "destructive" : "default"}>
              {e.icon}
              {e.label}
            </ContextMenuItem>
          )
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}

/** The same items in the row's "…" menu (DropdownMenu root is the caller's). */
export function ItemDropdownContent({ item }: { item: FileItem }) {
  const entries = useEntries(item);
  return (
    <DropdownMenuContent align="end" className="w-56">
      {entries.map((e, i) =>
        e === "sep" ? (
          <DropdownMenuSeparator key={i} />
        ) : (
          <DropdownMenuItem key={e.id} onSelect={e.run} disabled={e.disabled} variant={e.destructive ? "destructive" : "default"}>
            {e.icon}
            {e.label}
          </DropdownMenuItem>
        )
      )}
    </DropdownMenuContent>
  );
}
