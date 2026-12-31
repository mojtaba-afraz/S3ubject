import { useTranslation } from "react-i18next";
import { FolderOpen, Loader2, PlugZap, Plus, SearchX, Upload } from "lucide-react";
import { useStore, visibleItems, prefixOf } from "@/store";
import { actions } from "@/lib/actions";
import { formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorBlock } from "@/components/common/EmptyState";
import { BucketIcon, ProviderBadge } from "@/components/common/icons";
import { Toolbar } from "./Toolbar";
import { FileGrid, FileList } from "./FileViews";
import { DetailsPanel } from "./DetailsPanel";

export function FileExplorer() {
  const connections = useStore((s) => s.connections);
  const connId = useStore((s) => s.selectedConnectionId);
  const bucket = useStore((s) => s.selectedBucket);
  const detailsOpen = useStore((s) => s.detailsOpen);
  const hasBucket = !!(connId && bucket && connections.some((c) => c.id === connId));

  return (
    <>
      <Toolbar />
      <div className="relative flex min-h-0 flex-1">
        <section data-tour="explorer" className="relative min-w-0 flex-1 overflow-auto">
          {connections.length === 0 ? <NoConnection /> : !hasBucket ? <ChooseBucket /> : <Listing />}
          <DropOverlay />
        </section>
        {hasBucket && detailsOpen && (
          <DetailsPanel className="max-[1100px]:absolute max-[1100px]:inset-y-0 max-[1100px]:end-0 max-[1100px]:z-20 max-[1100px]:shadow-xl" />
        )}
      </div>
    </>
  );
}

function NoConnection() {
  const { t } = useTranslation();
  return (
    <EmptyState icon={<PlugZap />} title={t("explorer.noConnection.title")} body={t("explorer.noConnection.body")}>
      <Button onClick={actions.addConnection}>
        <Plus /> {t("explorer.noConnection.action")}
      </Button>
    </EmptyState>
  );
}

/** No bucket open: the buckets of the chosen (or first) connection, as cards. */
function ChooseBucket() {
  const { t } = useTranslation();
  const conn = useStore((s) => s.connections.find((c) => c.id === s.selectedConnectionId) ?? s.connections[0]);
  const buckets = useStore((s) => (conn ? s.buckets[conn.id] : undefined));
  const state = useStore((s) => (conn ? s.connectionState[conn.id] : undefined));
  const openBucket = useStore((s) => s.openBucket);
  const loadBuckets = useStore((s) => s.loadBuckets);
  if (!conn) return null;

  return (
    <div className="mx-auto max-w-3xl p-8">
      <div className="mb-6 flex items-center gap-3">
        <ProviderBadge provider={conn.provider} className="size-8 rounded-lg text-xs" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-semibold">{conn.name}</h1>
          <p className="text-sm text-muted-foreground">{t("explorer.noBucket.body")}</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => actions.newBucket(conn.id)}>
          <Plus /> {t("nav.newBucket")}
        </Button>
      </div>

      {state?.status === "error" ? (
        <ErrorBlock error={state.error} title={t("nav.bucketsFailed")} onRetry={() => void loadBuckets(conn.id)} />
      ) : !buckets ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-[66px] rounded-lg" />
          ))}
        </div>
      ) : buckets.length === 0 ? (
        <EmptyState icon={<BucketIcon />} title={t("explorer.noBucket.empty")} className="h-auto py-12">
          <Button onClick={() => actions.newBucket(conn.id)}>
            <Plus /> {t("explorer.noBucket.create")}
          </Button>
        </EmptyState>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
          {buckets.map((b) => (
            <li key={b.name}>
              <button
                type="button"
                onClick={() => openBucket(conn.id, b.name)}
                className="flex w-full items-center gap-3 rounded-lg border bg-card p-3 text-start transition-colors hover:border-ring/50 hover:bg-accent"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-link">
                  <BucketIcon className="size-5" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-medium" dir="auto">
                    {b.name}
                  </span>
                  {b.created && <span className="block text-xs text-muted-foreground tabular">{formatDate(b.created)}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Listing() {
  const { t } = useTranslation();
  const listing = useStore((s) => s.listing);
  const search = useStore((s) => s.search);
  const sortField = useStore((s) => s.sortField);
  const sortDir = useStore((s) => s.sortDir);
  const viewMode = useStore((s) => s.viewMode);
  const loadFiles = useStore((s) => s.loadFiles);
  const loadMore = useStore((s) => s.loadMore);
  const set = useStore((s) => s.set);
  const items = visibleItems({ listing, search, sortField, sortDir });

  if (listing.error) {
    return (
      <div className="mx-auto max-w-lg p-8">
        <ErrorBlock error={listing.error} title={t("explorer.error.title")} onRetry={() => void loadFiles()} />
      </div>
    );
  }
  if (listing.loading && listing.items.length === 0) return <ListSkeleton />;
  if (listing.items.length === 0) {
    return (
      <EmptyState icon={<FolderOpen />} title={t("explorer.empty.title")} body={t("explorer.empty.body")}>
        <Button onClick={actions.upload}>
          <Upload /> {t("explorer.empty.upload")}
        </Button>
      </EmptyState>
    );
  }
  if (items.length === 0) {
    return (
      <EmptyState icon={<SearchX />} title={t("explorer.noResults.title", { query: search.trim() })} body={t("explorer.noResults.body")}>
        <Button variant="outline" onClick={() => set({ search: "" })}>
          {t("toolbar.clearSearch")}
        </Button>
      </EmptyState>
    );
  }

  return (
    <div className="pb-4">
      {viewMode === "grid" ? <FileGrid items={items} /> : <FileList items={items} />}
      {listing.nextToken && (
        <div className="flex flex-col items-center gap-2 px-4 pt-4 text-xs text-muted-foreground">
          <span>{t("explorer.partial", { count: listing.items.length })}</span>
          <Button variant="outline" size="sm" onClick={() => void loadMore()} disabled={listing.loadingMore}>
            {listing.loadingMore && <Loader2 className="animate-spin" />}
            {t("explorer.loadMore")}
          </Button>
        </div>
      )}
    </div>
  );
}

function ListSkeleton() {
  return (
    <div aria-busy className="space-y-px pt-8">
      {Array.from({ length: 10 }, (_, i) => (
        <div key={i} className="flex h-8 items-center gap-3 px-4">
          <Skeleton className="size-4 rounded" />
          <Skeleton className="h-3 flex-1" style={{ maxWidth: `${40 + ((i * 37) % 45)}%` }} />
          <Skeleton className="ms-auto h-3 w-14" />
          <Skeleton className="h-3 w-24" />
        </div>
      ))}
    </div>
  );
}

function DropOverlay() {
  const { t } = useTranslation();
  const dragOver = useStore((s) => s.dragOver);
  const bucket = useStore((s) => s.selectedBucket);
  const path = useStore((s) => s.path);
  if (!dragOver) return null;
  return (
    <div className="pointer-events-none absolute inset-2 z-30 flex items-center justify-center rounded-xl border-2 border-dashed border-ring bg-primary/8 backdrop-blur-[2px]">
      <div className="flex items-center gap-2 rounded-lg bg-popover px-4 py-2.5 text-sm font-medium shadow-lg">
        <Upload className="size-4 text-link" aria-hidden />
        {t("explorer.dropHere", { location: `${bucket}/${prefixOf(path)}` })}
      </div>
    </div>
  );
}
