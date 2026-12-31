import { useTranslation } from "react-i18next";
import { CircleAlert, Loader2, MoreHorizontal, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useStore } from "@/store";
import { actions } from "@/lib/actions";
import { PROVIDERS } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { BucketIcon, ProviderBadge } from "@/components/common/icons";
import { EmptyState, ErrorBlock } from "@/components/common/EmptyState";
import { PageHeader } from "@/components/shell/PageHeader";
import type { Connection } from "@/types";

export function ConnectionsScreen() {
  const { t } = useTranslation();
  const connections = useStore((s) => s.connections);

  return (
    <>
      <PageHeader title={t("connections.title")}>
        <Button size="sm" onClick={actions.addConnection}>
          <Plus /> {t("nav.addConnection")}
        </Button>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl p-8">
          <p className="mb-6 text-sm text-muted-foreground">{t("connections.subtitle")}</p>
          {connections.length === 0 ? (
            <EmptyState title={t("connections.empty")} className="h-auto rounded-xl border border-dashed py-14">
              <Button onClick={actions.addConnection}>
                <Plus /> {t("nav.addConnection")}
              </Button>
            </EmptyState>
          ) : (
            <ul className="space-y-3">
              {connections.map((c) => (
                <ConnectionCard key={c.id} conn={c} />
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}

function ConnectionCard({ conn }: { conn: Connection }) {
  const { t } = useTranslation();
  const state = useStore((s) => s.connectionState[conn.id]);
  const buckets = useStore((s) => s.buckets[conn.id]);
  const loadBuckets = useStore((s) => s.loadBuckets);
  const openBucket = useStore((s) => s.openBucket);
  const set = useStore((s) => s.set);
  const closeBucket = useStore((s) => s.closeBucket);
  const status = state?.status ?? "idle";

  const open = () => {
    if (buckets?.length === 1) openBucket(conn.id, buckets[0].name);
    else {
      closeBucket();
      set({ selectedConnectionId: conn.id, screen: "explorer" });
    }
  };

  return (
    <li className="rounded-xl border bg-card p-4">
      <div className="flex items-start gap-3">
        <ProviderBadge provider={conn.provider} className="size-9 rounded-lg text-xs" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="truncate font-semibold">{conn.name}</h2>
            <StatusPill status={status} />
          </div>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {PROVIDERS[conn.provider].name} · <span className="font-mono">{conn.region}</span>
            {" · "}
            <span className="font-mono" dir="ltr">
              {conn.endpoint || t("connections.endpointDefault")}
            </span>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button size="sm" onClick={open} disabled={status === "error"}>
            {t("connections.open")}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`${t("common.more")}: ${conn.name}`}>
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onSelect={() => void loadBuckets(conn.id)}>
                <RefreshCw /> {t("connections.reconnect")}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => actions.newBucket(conn.id)}>
                <Plus /> {t("nav.newBucket")}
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
      </div>

      {status === "error" && (
        <ErrorBlock className="mt-3" compact error={state?.error} onRetry={() => void loadBuckets(conn.id)} />
      )}

      {buckets && buckets.length > 0 && (
        <div className="mt-3">
          <p className="mb-1.5 text-xs text-muted-foreground">{t("connections.buckets", { count: buckets.length })}</p>
          <ul className="flex flex-wrap gap-1.5">
            {buckets.slice(0, 12).map((b) => (
              <li key={b.name}>
                <button
                  type="button"
                  onClick={() => openBucket(conn.id, b.name)}
                  className="flex h-7 items-center gap-1.5 rounded-md border bg-background px-2 text-xs hover:bg-accent"
                >
                  <BucketIcon className="size-3.5 text-muted-foreground" />
                  <span dir="auto">{b.name}</span>
                </button>
              </li>
            ))}
            {buckets.length > 12 && (
              <li className="flex h-7 items-center px-1 text-xs text-muted-foreground">+{buckets.length - 12}</li>
            )}
          </ul>
        </div>
      )}
    </li>
  );
}

function StatusPill({ status }: { status: "idle" | "loading" | "connected" | "error" }) {
  const { t } = useTranslation();
  const label = t(`status.${status}`);
  if (status === "loading")
    return (
      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
        <Loader2 className="size-3 animate-spin" aria-hidden /> {label}
      </span>
    );
  if (status === "error")
    return (
      <span className="inline-flex items-center gap-1 text-xs text-destructive">
        <CircleAlert className="size-3" aria-hidden /> {label}
      </span>
    );
  if (status === "connected")
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <span className="size-1.5 rounded-full bg-success" aria-hidden /> {label}
      </span>
    );
  return null;
}
