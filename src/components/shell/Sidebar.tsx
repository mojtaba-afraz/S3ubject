import { useTranslation } from "react-i18next";
import {
  ChevronRight,
  CircleAlert,
  Keyboard,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  PlugZap,
  Settings,
  Trash2,
  RefreshCw,
  ChartPie,
} from "lucide-react";
import { useStore } from "@/store";
import { actions } from "@/lib/actions";
import { modKey } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/brand/Logo";
import { BucketIcon, ProviderBadge } from "@/components/common/icons";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Connection, Screen } from "@/types";

export function Sidebar() {
  const { t } = useTranslation();
  const connections = useStore((s) => s.connections);
  const screen = useStore((s) => s.screen);

  return (
    <aside data-tour="sidebar" className="glass-chrome flex w-60 shrink-0 flex-col border-e select-none" aria-label={t("nav.sidebar")}>
      {/* Title bar area: on macOS the window buttons sit at the start. */}
      <div data-tauri-drag-region className="flex h-13 shrink-0 items-center px-4 mac:ltr:pl-[84px]">
        <Logo className="pointer-events-none text-[15px]" markClassName="size-5" />
      </div>

      <nav aria-label={t("nav.storage")} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2 pb-2">
        <section>
          <div className="flex h-7 items-center justify-between ps-2 pe-1">
            <h2 className="text-xs font-medium text-muted-foreground">{t("nav.storage")}</h2>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon-xs" onClick={actions.addConnection} aria-label={t("nav.addConnection")}>
                  <Plus />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                {t("nav.addConnection")} <kbd className="font-sans opacity-70">{modKey}N</kbd>
              </TooltipContent>
            </Tooltip>
          </div>
          {connections.length === 0 ? (
            <div className="px-2 py-2">
              <p className="mb-2 text-xs text-muted-foreground">{t("nav.noConnections")}</p>
              <Button size="sm" variant="outline" className="w-full" onClick={actions.addConnection}>
                <Plus /> {t("nav.addConnection")}
              </Button>
            </div>
          ) : (
            <ul className="space-y-0.5">
              {connections.map((c) => (
                <ConnectionNode key={c.id} conn={c} />
              ))}
            </ul>
          )}
        </section>
      </nav>

      <nav aria-label={t("nav.app")} className="space-y-0.5 border-t p-2">
        <NavItem screen="connections" current={screen} icon={<PlugZap />} label={t("nav.connections")} />
        <NavItem screen="usage" current={screen} icon={<ChartPie />} label={t("nav.usage")} />
        <NavItem screen="settings" current={screen} icon={<Settings />} label={t("nav.settings")} />
        <button
          type="button"
          onClick={actions.shortcuts}
          className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-start text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <Keyboard className="size-4" aria-hidden />
          <span className="flex-1">{t("nav.shortcuts")}</span>
          <kbd className="font-sans text-xs">{modKey}/</kbd>
        </button>
      </nav>
    </aside>
  );
}

function NavItem({ screen, current, icon, label }: { screen: Screen; current: Screen; icon: React.ReactNode; label: string }) {
  const active = screen === current;
  return (
    <button
      type="button"
      onClick={() => actions.go(screen)}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-8 w-full items-center gap-2 rounded-md px-2 text-start [&_svg]:size-4",
        active ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground"
      )}
    >
      {icon}
      {label}
    </button>
  );
}

function ConnectionNode({ conn }: { conn: Connection }) {
  const { t } = useTranslation();
  const expanded = useStore((s) => !!s.expanded[conn.id]);
  const state = useStore((s) => s.connectionState[conn.id]);
  const buckets = useStore((s) => s.buckets[conn.id]);
  const saved = useStore((s) => s.manualBuckets[conn.id]);
  const toggleExpanded = useStore((s) => s.toggleExpanded);
  const loadBuckets = useStore((s) => s.loadBuckets);
  const status = state?.status ?? "idle";
  const listId = `buckets-${conn.id}`;

  return (
    <li>
      <div className="group/conn flex h-8 items-center rounded-md hover:bg-accent">
        <button
          type="button"
          onClick={() => toggleExpanded(conn.id)}
          aria-expanded={expanded}
          aria-controls={listId}
          className="flex h-full min-w-0 flex-1 items-center gap-1.5 ps-1 text-start"
        >
          <ChevronRight
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground transition-transform rtl:-scale-x-100",
              expanded && "rotate-90 rtl:-rotate-90"
            )}
            aria-hidden
          />
          <ProviderBadge provider={conn.provider} />
          <span className="min-w-0 flex-1 truncate font-medium">{conn.name}</span>
          <StatusMark status={status} />
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              className="me-1 opacity-0 group-hover/conn:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100"
              aria-label={`${t("common.more")}: ${conn.name}`}
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-48">
            <DropdownMenuItem onSelect={() => actions.newBucket(conn.id)}>
              <Plus /> {t("nav.newBucket")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void loadBuckets(conn.id)}>
              <RefreshCw /> {t("common.refresh")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => actions.editConnection(conn.id)}>
              <Pencil /> {t("nav.edit")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => actions.removeConnection(conn.id)}>
              <Trash2 /> {t("nav.remove")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {expanded && (
        <ul id={listId} className="mt-0.5 space-y-0.5">
          {status === "loading" && !buckets && (
            <li className="flex h-7 items-center gap-2 ps-8 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" aria-hidden /> {t("nav.loadingBuckets")}
            </li>
          )}
          {status === "error" && (
            <li className="ps-8 pe-2">
              <button
                type="button"
                onClick={() => void loadBuckets(conn.id)}
                className="flex w-full items-center gap-1.5 rounded-md py-1 text-start text-xs text-destructive hover:underline"
              >
                <CircleAlert className="size-3.5 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1">
                  {t("nav.bucketsFailed")} · {t("common.retry")}
                </span>
              </button>
              <button
                type="button"
                onClick={() => useStore.setState({ selectedConnectionId: conn.id, selectedBucket: null, path: [], screen: "explorer" })}
                className="w-full rounded-md py-1 text-start text-xs text-muted-foreground hover:text-foreground hover:underline"
              >
                {t("nav.openByName")}
              </button>
            </li>
          )}
          {buckets?.length === 0 && status !== "error" && (
            <li className="flex h-7 items-center justify-between ps-8 pe-1 text-xs text-muted-foreground">
              {t("nav.noBuckets")}
              <Button variant="ghost" size="xs" onClick={() => actions.newBucket(conn.id)}>
                <Plus /> {t("nav.newBucket")}
              </Button>
            </li>
          )}
          {buckets?.map((b) => (
            <BucketNode key={b.name} connId={conn.id} name={b.name} />
          ))}
          {/* Opened by name: shown when these keys can't list buckets. */}
          {status === "error" && saved?.map((name) => <BucketNode key={`saved-${name}`} connId={conn.id} name={name} />)}
        </ul>
      )}
    </li>
  );
}

function BucketNode({ connId, name }: { connId: string; name: string }) {
  const active = useStore((s) => s.screen === "explorer" && s.selectedConnectionId === connId && s.selectedBucket === name);
  const openBucket = useStore((s) => s.openBucket);
  return (
    <li>
      <button
        type="button"
        onClick={() => openBucket(connId, name)}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex h-7 w-full items-center gap-2 rounded-md ps-8 pe-2 text-start",
          active ? "bg-primary text-primary-foreground" : "hover:bg-accent"
        )}
      >
        <BucketIcon className={cn("size-3.5", !active && "text-muted-foreground")} />
        <span className="min-w-0 flex-1 truncate" dir="auto">
          {name}
        </span>
      </button>
    </li>
  );
}

/** Connection status as an icon with a text label (never color alone). */
function StatusMark({ status }: { status: "idle" | "loading" | "connected" | "error" }) {
  const { t } = useTranslation();
  const label = t(`status.${status}`);
  if (status === "loading") return <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" aria-label={label} />;
  if (status === "error") return <CircleAlert className="size-3.5 shrink-0 text-destructive" aria-label={label} />;
  if (status === "connected") return <span className="me-1 size-1.5 shrink-0 rounded-full bg-success" role="img" aria-label={label} />;
  return null;
}
