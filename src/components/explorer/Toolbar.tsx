import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowUp,
  Copy,
  Download,
  FolderPlus,
  LayoutGrid,
  List,
  MoreHorizontal,
  PanelRight,
  RefreshCw,
  Search,
  Upload,
  X,
} from "lucide-react";
import { useStore } from "@/store";
import { actions, SEARCH_INPUT_ID } from "@/lib/actions";
import { modKey } from "@/lib/platform";
import { copyText } from "@/lib/system";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { BucketIcon } from "@/components/common/icons";
import { itemActions } from "./itemActions";

function Tip({ label, shortcut, children }: { label: string; shortcut?: string; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>
        {label}
        {shortcut && <kbd className="ms-1.5 font-sans opacity-70">{shortcut}</kbd>}
      </TooltipContent>
    </Tooltip>
  );
}

/** Title bar of the explorer: where you are, and what you can do there. */
export function Toolbar() {
  const { t } = useTranslation();
  const bucket = useStore((s) => s.selectedBucket);
  const conn = useStore((s) => s.connections.find((c) => c.id === s.selectedConnectionId));
  const path = useStore((s) => s.path);
  const search = useStore((s) => s.search);
  const viewMode = useStore((s) => s.viewMode);
  const detailsOpen = useStore((s) => s.detailsOpen);
  const loading = useStore((s) => s.listing.loading);
  const selectedCount = useStore((s) => s.selected.length);
  const set = useStore((s) => s.set);
  const goToPath = useStore((s) => s.goToPath);
  const goUp = useStore((s) => s.goUp);
  const closeBucket = useStore((s) => s.closeBucket);
  const hasBucket = !!(conn && bucket);

  const copyPath = async () => {
    if (!bucket) return;
    await copyText(`s3://${bucket}/${path.map((p) => p + "/").join("")}`, t("toolbar.pathCopied"));
  };

  return (
    <header data-tauri-drag-region data-tour="toolbar" className="flex h-13 shrink-0 items-center gap-2 border-b px-3 mac:rtl:pl-[84px]">
      {hasBucket && (
        <Tip label={t("toolbar.up")} shortcut={`${modKey}↑`}>
          <Button variant="ghost" size="icon-sm" onClick={goUp} disabled={path.length === 0} aria-label={t("toolbar.up")}>
            <ArrowUp />
          </Button>
        </Tip>
      )}

      {/* Breadcrumb: every part is a way back. */}
      <nav aria-label={t("toolbar.breadcrumb")} className="min-w-0 flex-1" data-tauri-drag-region>
        <ol className="flex min-w-0 items-center gap-0.5 text-sm" data-tauri-drag-region>
          {conn && (
            <li className="flex min-w-0 shrink-[2] items-center max-xl:hidden">
              <button
                type="button"
                onClick={closeBucket}
                className="truncate rounded px-1.5 py-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                {conn.name}
              </button>
            </li>
          )}
          {bucket && (
            <>
              <Sep className="max-xl:hidden" />
              <li className="flex min-w-0 shrink items-center">
                <button
                  type="button"
                  onClick={() => goToPath([])}
                  aria-current={path.length === 0 ? "page" : undefined}
                  className={cn(
                    "flex min-w-0 items-center gap-1.5 rounded px-1.5 py-0.5 hover:bg-accent",
                    path.length === 0 ? "font-semibold" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <BucketIcon className="size-3.5" />
                  <span className="truncate" dir="auto">
                    {bucket}
                  </span>
                </button>
              </li>
            </>
          )}
          {path.map((seg, i) => {
            const last = i === path.length - 1;
            return (
              <Fragment key={i}>
                <Sep />
                <li className="flex min-w-0 shrink items-center">
                  <button
                    type="button"
                    onClick={() => goToPath(path.slice(0, i + 1))}
                    aria-current={last ? "page" : undefined}
                    className={cn(
                      "truncate rounded px-1.5 py-0.5 hover:bg-accent",
                      last ? "font-semibold" : "text-muted-foreground hover:text-foreground"
                    )}
                    dir="auto"
                  >
                    {seg}
                  </button>
                </li>
              </Fragment>
            );
          })}
          {hasBucket && (
            <li className="shrink-0">
              <Tip label={t("toolbar.copyPath")}>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="ms-0.5 text-muted-foreground"
                  onClick={copyPath}
                  aria-label={t("toolbar.copyPath")}
                >
                  <Copy />
                </Button>
              </Tip>
            </li>
          )}
        </ol>
      </nav>

      {hasBucket && (
        <>
          <InputGroup className="h-8 w-44 shrink-0 lg:w-56">
            <InputGroupAddon>
              <Search />
            </InputGroupAddon>
            <InputGroupInput
              id={SEARCH_INPUT_ID}
              value={search}
              onChange={(e) => set({ search: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Escape" && search) {
                  e.stopPropagation();
                  set({ search: "" });
                }
              }}
              placeholder={t("toolbar.search")}
              aria-label={t("toolbar.search")}
              spellCheck={false}
            />
            {search && (
              <InputGroupAddon align="inline-end">
                <InputGroupButton size="icon-xs" onClick={() => set({ search: "" })} aria-label={t("toolbar.clearSearch")}>
                  <X />
                </InputGroupButton>
              </InputGroupAddon>
            )}
          </InputGroup>

          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={viewMode}
            onValueChange={(v) => v && set({ viewMode: v as "list" | "grid" })}
            className="shrink-0 max-lg:hidden"
          >
            <ToggleGroupItem value="list" aria-label={t("toolbar.listView")} title={`${t("toolbar.listView")} (${modKey}1)`}>
              <List />
            </ToggleGroupItem>
            <ToggleGroupItem value="grid" aria-label={t("toolbar.gridView")} title={`${t("toolbar.gridView")} (${modKey}2)`}>
              <LayoutGrid />
            </ToggleGroupItem>
          </ToggleGroup>

          <Tip label={t("details.title")}>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => set({ detailsOpen: !detailsOpen })}
              aria-pressed={detailsOpen}
              aria-label={t("details.title")}
              className={cn(detailsOpen && "bg-accent text-foreground")}
            >
              <PanelRight className="rtl:-scale-x-100" />
            </Button>
          </Tip>

          <Tip label={t("common.refresh")} shortcut={`${modKey}R`}>
            <Button variant="ghost" size="icon-sm" onClick={actions.refresh} aria-label={t("common.refresh")} className="max-xl:hidden">
              <RefreshCw className={cn(loading && "animate-spin")} />
            </Button>
          </Tip>

          <Button variant="outline" size="sm" onClick={actions.newFolder} className="max-xl:hidden">
            <FolderPlus /> {t("toolbar.newFolder")}
          </Button>

          {/* What doesn't fit at narrow widths. */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" className="xl:hidden" aria-label={t("common.more")}>
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onSelect={actions.newFolder}>
                <FolderPlus /> {t("toolbar.newFolder")}
                <DropdownMenuShortcut>⇧{modKey}N</DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={actions.refresh}>
                <RefreshCw /> {t("common.refresh")}
                <DropdownMenuShortcut>{modKey}R</DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuItem className="lg:hidden" onSelect={() => set({ viewMode: viewMode === "list" ? "grid" : "list" })}>
                {viewMode === "list" ? <LayoutGrid /> : <List />}
                {viewMode === "list" ? t("toolbar.gridView") : t("toolbar.listView")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {selectedCount > 0 && (
            <Button variant="outline" size="sm" onClick={() => void itemActions.downloadSelection()}>
              <Download />
              {selectedCount > 1 ? t("transfers.downloadMany", { count: selectedCount }) : t("transfers.downloadOne")}
            </Button>
          )}

          <Tip label={t("toolbar.upload")} shortcut={`${modKey}U`}>
            <Button size="sm" onClick={actions.upload}>
              <Upload /> {t("toolbar.upload")}
            </Button>
          </Tip>
        </>
      )}
    </header>
  );
}

function Sep({ className }: { className?: string }) {
  return (
    <li aria-hidden className={cn("shrink-0 px-0.5 text-muted-foreground/60", className)} data-tauri-drag-region>
      /
    </li>
  );
}
