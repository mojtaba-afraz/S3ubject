import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { FolderOpen, Loader2, PlugZap, Plus, SearchX, Upload, X } from "lucide-react";
import { useStore, visibleItems, prefixOf } from "@/store";
import { actions } from "@/lib/actions";
import { formatBytes, formatDate } from "@/lib/format";
import { useUsage, usageKey } from "@/store/usage";
import { friendlyError } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { bucketNameProblem } from "@/lib/constants";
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
  const path = useStore((s) => s.path);
  const { t } = useTranslation();

  return (
    <>
      {/* The bucket picker has its own visible h1; elsewhere name the place for screen readers. */}
      {(connections.length === 0 || hasBucket) && (
        <h1 className="sr-only">
          {hasBucket ? t("explorer.listLabel", { location: `${bucket}/${prefixOf(path)}` }) : t("explorer.noConnection.title")}
        </h1>
      )}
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
        <div className="space-y-4">
          <ErrorBlock error={state.error} title={t("nav.bucketsFailed")} onRetry={() => void loadBuckets(conn.id)} />
          <SavedBuckets connId={conn.id} />
          <OpenByName onOpen={(name) => openByName(conn.id, name)} />
        </div>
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
                  <BucketMeta connId={conn.id} name={b.name} created={b.created} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Opens a typed bucket name and saves it on the connection once its listing
 * loads, so a typo is not kept.
 */
function openByName(connId: string, name: string) {
  const s = useStore.getState();
  s.openBucket(connId, name);
  const unsub = useStore.subscribe((now) => {
    if (now.selectedConnectionId !== connId || now.selectedBucket !== name) return unsub();
    if (now.listing.loading) return;
    unsub();
    if (!now.listing.error) now.rememberBucket(connId, name);
  });
}

/** Buckets saved from "Open a bucket by name", for keys that can't list them. */
function SavedBuckets({ connId }: { connId: string }) {
  const { t } = useTranslation();
  const saved = useStore((s) => s.manualBuckets[connId]);
  const openBucket = useStore((s) => s.openBucket);
  const forget = useStore((s) => s.forgetBucket);
  if (!saved?.length) return null;
  return (
    <section aria-labelledby={`saved-${connId}`}>
      <h2 id={`saved-${connId}`} className="mb-2 text-sm font-medium">
        {t("explorer.savedBuckets")}
      </h2>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
        {saved.map((name) => (
          <li key={name} className="group relative">
            <button
              type="button"
              onClick={() => openBucket(connId, name)}
              className="flex w-full items-center gap-3 rounded-lg border bg-card p-3 pe-10 text-start transition-colors hover:border-ring/50 hover:bg-accent"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-link">
                <BucketIcon className="size-5" />
              </span>
              <span className="min-w-0">
                <span className="block truncate font-medium" dir="auto">
                  {name}
                </span>
                <BucketMeta connId={connId} name={name} />
              </span>
            </button>
            <Button
              variant="ghost"
              size="icon-xs"
              className="absolute top-1/2 end-2 -translate-y-1/2"
              onClick={() => forget(connId, name)}
              aria-label={t("explorer.forgetBucket", { name })}
            >
              <X />
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Creation date, plus the size from the last usage scan when there is one. */
function BucketMeta({ connId, name, created }: { connId: string; name: string; created?: number | null }) {
  const u = useUsage((s) => s.usage[usageKey(connId, name)]);
  if (!created && !u) return null;
  return (
    <span className="block text-xs text-muted-foreground tabular">
      {[u ? formatBytes(u.bytes) : null, created ? formatDate(created) : null].filter(Boolean).join(" · ")}
    </span>
  );
}

/**
 * Keys limited to some buckets can't list them, so every way in that depends
 * on the bucket list is closed: let the user type the name instead.
 */
function OpenByName({ onOpen }: { onOpen: (name: string) => void }) {
  const { t } = useTranslation();
  const id = useId();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="rounded-lg border bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const v = name.trim();
        const problem = bucketNameProblem(v);
        if (problem) return setError(t(problem));
        onOpen(v);
      }}
    >
      <Label htmlFor={id}>{t("explorer.openByName.label")}</Label>
      <p id={`${id}-help`} className="mt-1 text-xs text-muted-foreground">
        {t("explorer.openByName.help")}
      </p>
      <div className="mt-2 flex gap-2">
        <Input
          id={id}
          value={name}
          dir="ltr"
          className="font-mono"
          spellCheck={false}
          autoCapitalize="off"
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-err` : `${id}-help`}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
        />
        <Button type="submit" variant="outline">
          {t("explorer.openByName.open")}
        </Button>
      </div>
      {error && (
        <p id={`${id}-err`} className="mt-1.5 text-xs text-destructive">
          {error}
        </p>
      )}
    </form>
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
    // On a partly loaded folder the search only saw what is loaded: say so, and keep "Load more".
    const partial = !!listing.nextToken;
    return (
      <EmptyState
        icon={<SearchX />}
        title={t("explorer.noResults.title", { query: search.trim() })}
        body={partial ? t("explorer.noResults.partial", { count: listing.items.length }) : t("explorer.noResults.body")}
      >
        <Button variant="outline" onClick={() => set({ search: "" })}>
          {t("toolbar.clearSearch")}
        </Button>
        {partial && <LoadMore />}
      </EmptyState>
    );
  }

  return (
    <div className="pb-4">
      {viewMode === "grid" ? <FileGrid items={items} /> : <FileList items={items} />}
      {listing.nextToken && (
        <div className="flex flex-col items-center gap-2 px-4 pt-4 text-xs text-muted-foreground">
          <span>{t("explorer.partial", { count: listing.items.length })}</span>
          <LoadMore />
        </div>
      )}
    </div>
  );
}

/** "Load more", with its error shown right here (not only as a toast). */
function LoadMore() {
  const { t } = useTranslation();
  const listing = useStore((s) => s.listing);
  const loadMore = useStore((s) => s.loadMore);
  const error = listing.loadMoreError ? friendlyError(listing.loadMoreError) : null;
  return (
    <>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {t("explorer.loadMoreFailed")}: {error.message}
        </p>
      )}
      <Button variant="outline" size="sm" onClick={() => void loadMore()} disabled={listing.loadingMore}>
        {listing.loadingMore && <Loader2 className="animate-spin" />}
        {error ? t("common.retry") : t("explorer.loadMore")}
      </Button>
    </>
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
