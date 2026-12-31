import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowUp, MoreHorizontal } from "lucide-react";
import { useStore, prefixOf } from "@/store";
import { formatBytes, formatDate, formatDateTime } from "@/lib/format";
import { hasMod, isMac } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { FileTypeIcon } from "@/components/common/icons";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ItemContextMenu, ItemDropdownContent } from "./ItemMenu";
import { itemActions } from "./itemActions";
import type { FileItem, SortField } from "@/types";

/**
 * Selection and keyboard behaviour shared by the list and the grid:
 * arrows move (Shift extends), ⌘/Ctrl-click toggles, Shift-click selects a
 * range, Enter opens, Delete asks to delete, the menu key or Shift+F10 opens
 * the item's menu, Esc clears.
 */
/**
 * Set when the keyboard opens a folder or goes up, so the next listing takes
 * focus (its first item, or the folder we came from) instead of leaving it on
 * the page body when the focused row disappears.
 */
let focusAfterLoad: { name: string | null } | null = null;

/** Go up a folder and, once the parent is listed, focus the folder we left. */
export function goUpKeepingFocus() {
  const { path, goUp } = useStore.getState();
  if (!path.length) return;
  focusAfterLoad = { name: path[path.length - 1] };
  goUp();
}

function useItemNavigation(items: FileItem[], columns: () => number) {
  const selected = useStore((s) => s.selected);
  const select = useStore((s) => s.select);
  const [focus, setFocus] = useState(0);
  const anchor = useRef(0);
  const container = useRef<HTMLDivElement>(null);

  // Keep the focus index inside the list when it shrinks or changes folder.
  useEffect(() => {
    setFocus((f) => Math.min(f, Math.max(0, items.length - 1)));
  }, [items.length]);

  const focusItem = (i: number) => {
    setFocus(i);
    const el = container.current?.querySelector<HTMLElement>(`[data-index="${i}"]`);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "nearest" });
  };

  useEffect(() => {
    if (!focusAfterLoad || items.length === 0) return;
    const { name } = focusAfterLoad;
    focusAfterLoad = null;
    const i = Math.max(0, name == null ? 0 : items.findIndex((x) => x.kind === "folder" && x.name === name));
    anchor.current = i;
    if (name != null) select([items[i].key]);
    requestAnimationFrame(() => focusItem(i));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when a new listing arrives
  }, [items]);

  const openWithKeyboard = (item: FileItem) => {
    if (item.kind === "folder") focusAfterLoad = { name: null };
    itemActions.open(item);
  };

  const rangeKeys = (a: number, b: number) => items.slice(Math.min(a, b), Math.max(a, b) + 1).map((i) => i.key);

  const onItemClick = (e: MouseEvent, i: number) => {
    const key = items[i].key;
    if (e.shiftKey) {
      select(rangeKeys(anchor.current, i));
    } else if (hasMod(e)) {
      select(selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key]);
      anchor.current = i;
    } else {
      select([key]);
      anchor.current = i;
    }
    setFocus(i);
  };

  /** Right-click selects the item first unless it is part of the selection. */
  const onItemMenu = (i: number) => {
    if (!selected.includes(items[i].key)) {
      select([items[i].key]);
      anchor.current = i;
    }
    setFocus(i);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // Menus are portalled but React still bubbles their keys up to here.
    if (items.length === 0 || !container.current?.contains(e.target as Node)) return;
    const move = (to: number) => {
      e.preventDefault();
      const i = Math.max(0, Math.min(items.length - 1, to));
      if (e.shiftKey) select(rangeKeys(anchor.current, i));
      else {
        select([items[i].key]);
        anchor.current = i;
      }
      focusItem(i);
    };
    const item = items[focus];
    const cols = columns();

    if (e.key === "ArrowUp" && hasMod(e)) {
      e.preventDefault();
      goUpKeepingFocus();
    } else if (e.key === "ArrowDown" && hasMod(e) && item) {
      e.preventDefault();
      openWithKeyboard(item);
    } else if (e.key === "ArrowDown") move(focus + cols);
    else if (e.key === "ArrowUp") move(focus - cols);
    else if (e.key === "ArrowRight" && cols > 1) move(focus + (document.dir === "rtl" ? -1 : 1));
    else if (e.key === "ArrowLeft" && cols > 1) move(focus + (document.dir === "rtl" ? 1 : -1));
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(items.length - 1);
    else if (e.key === "Enter" && item) {
      e.preventDefault();
      openWithKeyboard(item);
    } else if (e.key === " " && item) {
      e.preventDefault();
      select(selected.includes(item.key) ? selected.filter((k) => k !== item.key) : [...selected, item.key]);
      anchor.current = focus;
    } else if (hasMod(e) && e.key.toLowerCase() === "a") {
      e.preventDefault();
      select(items.map((i) => i.key));
    } else if ((e.key === "Delete" || (isMac && hasMod(e) && e.key === "Backspace")) && item) {
      e.preventDefault();
      itemActions.deleteSelection(item);
    } else if (e.key === "Backspace" && !isMac) {
      e.preventDefault();
      goUpKeepingFocus();
    } else if (e.key === "Escape" && selected.length) {
      e.preventDefault();
      select([]);
    } else if ((e.key === "F10" && e.shiftKey) || e.key === "ContextMenu") {
      e.preventDefault();
      const el = container.current?.querySelector<HTMLElement>(`[data-index="${focus}"]`);
      if (!el) return;
      onItemMenu(focus);
      const r = el.getBoundingClientRect();
      el.dispatchEvent(
        new window.MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + 24, clientY: r.bottom - 4 })
      );
    }
  };

  return { container, focus, setFocus, selected, onItemClick, onItemMenu, onKeyDown };
}

function SortHeader({ field, label, className }: { field: SortField; label: string; className?: string }) {
  const { t } = useTranslation();
  const sortField = useStore((s) => s.sortField);
  const sortDir = useStore((s) => s.sortDir);
  const setSort = useStore((s) => s.setSort);
  const active = sortField === field;
  return (
    <div role="columnheader" aria-sort={active ? (sortDir === "asc" ? "ascending" : "descending") : "none"} className={className}>
      <button
        type="button"
        onClick={() => setSort(field)}
        className={cn(
          "inline-flex h-6 items-center gap-1 rounded px-1 -mx-1 hover:bg-accent hover:text-foreground",
          active && "text-foreground"
        )}
      >
        {label}
        {active &&
          (sortDir === "asc" ? (
            <ArrowUp className="size-3" aria-label={t("explorer.columns.sortAsc")} />
          ) : (
            <ArrowDown className="size-3" aria-label={t("explorer.columns.sortDesc")} />
          ))}
      </button>
    </div>
  );
}

function RowMenuButton({ item, onOpen }: { item: FileItem; onOpen: () => void }) {
  const { t } = useTranslation();
  return (
    <DropdownMenu onOpenChange={(open) => open && onOpen()}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          tabIndex={-1}
          aria-label={`${t("common.more")}: ${item.name}`}
          className="opacity-0 group-hover/row:opacity-100 group-aria-selected/row:opacity-100 aria-expanded:opacity-100"
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <ItemDropdownContent item={item} />
    </DropdownMenu>
  );
}

export function FileList({ items }: { items: FileItem[] }) {
  const { t } = useTranslation();
  const bucket = useStore((s) => s.selectedBucket);
  const path = useStore((s) => s.path);
  const nav = useItemNavigation(items, () => 1);

  return (
    <div
      ref={nav.container}
      role="grid"
      aria-multiselectable
      aria-rowcount={items.length + 1}
      aria-label={t("explorer.listLabel", { location: `${bucket}/${prefixOf(path)}` })}
      onKeyDown={nav.onKeyDown}
      className="min-w-[480px] text-[13px]"
    >
      <div
        role="row"
        className="sticky top-0 z-10 flex h-8 items-center gap-3 border-b bg-background/95 px-4 text-xs font-medium text-muted-foreground backdrop-blur"
      >
        <SortHeader field="name" label={t("explorer.columns.name")} className="min-w-0 flex-1" />
        <SortHeader field="size" label={t("explorer.columns.size")} className="w-20 text-end" />
        <SortHeader field="modified" label={t("explorer.columns.modified")} className="w-32" />
        <div role="columnheader" className="w-6">
          <span className="sr-only">{t("common.more")}</span>
        </div>
      </div>
      {items.map((item, i) => {
        const isSelected = nav.selected.includes(item.key);
        return (
          <ItemContextMenu key={item.key} item={item} onOpen={() => nav.onItemMenu(i)}>
            <div
              role="row"
              aria-rowindex={i + 2}
              aria-selected={isSelected}
              data-index={i}
              tabIndex={i === nav.focus ? 0 : -1}
              onFocus={() => nav.setFocus(i)}
              onClick={(e) => nav.onItemClick(e, i)}
              onDoubleClick={() => itemActions.open(item)}
              className={cn(
                "group/row flex h-8 items-center gap-3 border-s-2 border-transparent ps-3.5 pe-4 outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-ring",
                isSelected ? "border-primary bg-selection" : "hover:bg-muted/70"
              )}
            >
              <div role="gridcell" className="flex min-w-0 flex-1 items-center gap-2.5">
                <FileTypeIcon item={item} />
                <span className="truncate" dir="auto" title={item.name}>
                  {item.name}
                </span>
              </div>
              <div role="gridcell" className="w-20 text-end text-muted-foreground tabular">
                {item.kind === "folder" ? "" : formatBytes(item.size)}
              </div>
              <div role="gridcell" className="w-32 truncate text-muted-foreground tabular" title={formatDateTime(item.modified)}>
                {item.kind === "folder" ? "" : formatDate(item.modified)}
              </div>
              <div role="gridcell" className="flex w-6 justify-end">
                <RowMenuButton item={item} onOpen={() => nav.onItemMenu(i)} />
              </div>
            </div>
          </ItemContextMenu>
        );
      })}
    </div>
  );
}

export function FileGrid({ items }: { items: FileItem[] }) {
  const { t } = useTranslation();
  const bucket = useStore((s) => s.selectedBucket);
  const path = useStore((s) => s.path);
  const gridRef = useRef<HTMLDivElement>(null);
  const columns = () => {
    const tiles = gridRef.current?.querySelectorAll<HTMLElement>("[data-index]");
    if (!tiles?.length) return 1;
    const top = tiles[0].offsetTop;
    let n = 0;
    while (n < tiles.length && tiles[n].offsetTop === top) n++;
    return Math.max(1, n);
  };
  const nav = useItemNavigation(items, columns);

  return (
    <div
      ref={(el) => {
        nav.container.current = el;
        gridRef.current = el;
      }}
      role="listbox"
      aria-multiselectable
      aria-orientation="horizontal"
      aria-label={t("explorer.listLabel", { location: `${bucket}/${prefixOf(path)}` })}
      onKeyDown={nav.onKeyDown}
      className="grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-1 p-3"
    >
      {items.map((item, i) => {
        const isSelected = nav.selected.includes(item.key);
        return (
          <ItemContextMenu key={item.key} item={item} onOpen={() => nav.onItemMenu(i)}>
            <div
              role="option"
              aria-selected={isSelected}
              data-index={i}
              tabIndex={i === nav.focus ? 0 : -1}
              onFocus={() => nav.setFocus(i)}
              onClick={(e) => nav.onItemClick(e, i)}
              onDoubleClick={() => itemActions.open(item)}
              title={item.name}
              className={cn(
                "flex flex-col items-center gap-2 rounded-lg px-2 pt-4 pb-2.5 text-center ring-inset outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring",
                isSelected ? "bg-selection ring-1 ring-primary/60" : "hover:bg-muted/70"
              )}
            >
              <FileTypeIcon item={item} className="size-10 stroke-[1.4]" />
              <span className="line-clamp-2 w-full text-xs break-all" dir="auto">
                {item.name}
              </span>
              <span className="text-[11px] text-muted-foreground tabular">
                {item.kind === "folder" ? t("explorer.folder") : formatBytes(item.size)}
              </span>
            </div>
          </ItemContextMenu>
        );
      })}
    </div>
  );
}
