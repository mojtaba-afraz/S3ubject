import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, ChevronDown, FolderOpen, Gauge, HardDrive, Loader2, RefreshCw, Square } from "lucide-react";
import { useStore } from "@/store";
import { useUsage, usageKey, type BucketUsage, type ScanProgress } from "@/store/usage";
import { FILE_TYPES, type FileTypeKey } from "@/lib/constants";
import { formatAgo, formatBytes, formatNumber, formatShare } from "@/lib/format";
import { actions } from "@/lib/actions";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorBlock } from "@/components/common/EmptyState";
import { BucketIcon, ProviderBadge } from "@/components/common/icons";
import { PageHeader } from "@/components/shell/PageHeader";
import type { Connection } from "@/types";

/** The listed buckets, or (when listing is denied) the ones saved by name. */
function bucketNames(listed: { name: string }[] | undefined, saved: string[] | undefined): string[] {
  return listed?.map((b) => b.name) ?? saved ?? [];
}

type TypeSlice = { type: FileTypeKey; bytes: number; objects: number };

/** Biggest first; empty types left out. */
function slices(byType: BucketUsage["byType"]): TypeSlice[] {
  return (Object.entries(byType) as [FileTypeKey, { bytes: number; objects: number }][])
    .map(([type, e]) => ({ type, ...e }))
    .filter((s) => s.objects > 0)
    .sort((a, b) => b.bytes - a.bytes);
}

function mergeTypes(list: BucketUsage[]): BucketUsage["byType"] {
  const out: BucketUsage["byType"] = {};
  for (const u of list)
    for (const [k, e] of Object.entries(u.byType) as [FileTypeKey, { bytes: number; objects: number }][]) {
      const cur = (out[k] ??= { bytes: 0, objects: 0 });
      cur.bytes += e.bytes;
      cur.objects += e.objects;
    }
  return out;
}

/** How much each connection and bucket holds, and what fills it. Scans run on request. */
export function UsageScreen() {
  const { t } = useTranslation();
  const connections = useStore((s) => s.connections);
  const buckets = useStore((s) => s.buckets);
  const connectionState = useStore((s) => s.connectionState);
  const manual = useStore((s) => s.manualBuckets);
  const usage = useUsage((s) => s.usage);
  const scans = useUsage((s) => s.scans);
  const scan = useUsage((s) => s.scan);

  const all = connections.flatMap((c) =>
    bucketNames(buckets[c.id], connectionState[c.id]?.status === "error" ? manual[c.id] : undefined).map((bucket) => ({ conn: c, bucket }))
  );
  const scanned = all.map((x) => usage[usageKey(x.conn.id, x.bucket)]).filter(Boolean) as BucketUsage[];
  const running = Object.values(scans).some((s) => s.status === "running");

  const scanAll = async () => {
    for (const x of all) await scan(x.conn.id, x.bucket);
  };

  return (
    <>
      <PageHeader title={t("usage.title")}>
        {all.length > 0 && (
          <Button size="sm" variant="outline" onClick={() => void scanAll()} disabled={running}>
            {running ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            {scanned.length ? t("usage.rescanAll") : t("usage.scanAll")}
          </Button>
        )}
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl space-y-6 p-8">
          {connections.length === 0 ? (
            <EmptyState icon={<Gauge />} title={t("usage.noConnections")} className="h-auto rounded-xl border border-dashed py-14">
              <Button onClick={actions.addConnection}>{t("nav.addConnection")}</Button>
            </EmptyState>
          ) : (
            <>
              <Overview scanned={scanned} total={all.length} />
              {connections.map((c) => (
                <ConnectionUsage key={c.id} conn={c} />
              ))}
              <p className="text-xs text-muted-foreground">{t("usage.note")}</p>
            </>
          )}
        </div>
      </div>
    </>
  );
}

function Overview({ scanned, total }: { scanned: BucketUsage[]; total: number }) {
  const { t } = useTranslation();
  const bytes = scanned.reduce((n, u) => n + u.bytes, 0);
  const objects = scanned.reduce((n, u) => n + u.objects, 0);
  const types = slices(mergeTypes(scanned));
  const partial = scanned.some((u) => !u.complete);

  return (
    <section aria-labelledby="usage-total" className="rounded-xl border bg-card p-5">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <h2 id="usage-total" className="text-sm text-muted-foreground">
            {t("usage.total")}
          </h2>
          <p className="mt-1 text-3xl font-semibold tracking-tight tabular">
            {scanned.length ? formatBytes(bytes) : "—"}
            {partial && <span className="ms-1 align-top text-base text-muted-foreground">+</span>}
          </p>
        </div>
        <p className="text-sm text-muted-foreground tabular">
          {scanned.length
            ? t("usage.summary", {
                files: t("usage.objects", { count: objects, objects: formatNumber(objects) }),
                count: scanned.length,
                total,
              })
            : t("usage.notScannedYet", { count: total })}
        </p>
      </div>
      {types.length > 0 && (
        <>
          <StackedBar slices={types} total={bytes} className="mt-5" />
          <Legend slices={types} total={bytes} className="mt-4 grid-cols-2 sm:grid-cols-3" />
        </>
      )}
    </section>
  );
}

function ConnectionUsage({ conn }: { conn: Connection }) {
  const { t } = useTranslation();
  const buckets = useStore((s) => s.buckets[conn.id]);
  const state = useStore((s) => s.connectionState[conn.id]);
  const loadBuckets = useStore((s) => s.loadBuckets);
  const saved = useStore((s) => s.manualBuckets[conn.id]);
  const usage = useUsage((s) => s.usage);
  const [open, setOpen] = useState<string | null>(null);

  const denied = state?.status === "error";
  const list = bucketNames(buckets, denied ? saved : undefined);
  const results = list.map((b) => usage[usageKey(conn.id, b)]);
  const max = Math.max(0, ...results.map((u) => u?.bytes ?? 0));
  const known = results.filter(Boolean) as BucketUsage[];
  const sum = known.reduce((n, u) => n + u.bytes, 0);
  const checkDisk = useUsage((s) => s.checkDisk);

  useEffect(() => {
    void checkDisk(conn.id);
  }, [checkDisk, conn.id, conn.endpoint, conn.region, conn.provider]);

  return (
    <section aria-labelledby={`usage-${conn.id}`} className="rounded-xl border bg-card">
      <header className="flex items-center gap-3 border-b px-4 py-3">
        <ProviderBadge provider={conn.provider} className="size-7 rounded-md text-[10px]" />
        <div className="min-w-0 flex-1">
          <h2 id={`usage-${conn.id}`} className="truncate font-medium">
            {conn.name}
          </h2>
          <p className="text-xs text-muted-foreground tabular">{t("usage.bucketsScanned", { done: known.length, count: list.length })}</p>
        </div>
        <span className="text-sm font-medium tabular">{known.length ? formatBytes(sum) : "—"}</span>
      </header>

      <CapacityMeter
        conn={conn}
        used={sum}
        allCounted={list.length > 0 && known.length === list.length}
        partial={known.some((u) => !u.complete)}
      />

      {denied && (
        <div className="p-4">
          <ErrorBlock error={state.error} title={t("nav.bucketsFailed")} onRetry={() => void loadBuckets(conn.id)} compact />
        </div>
      )}
      {denied && list.length === 0 ? null : !buckets && !denied ? (
        <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden /> {t("nav.loadingBuckets")}
        </p>
      ) : list.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">{t("nav.noBuckets")}</p>
      ) : (
        <ul className="divide-y">
          {list.map((b, i) => (
            <BucketRow
              key={b}
              conn={conn}
              bucket={b}
              usage={results[i]}
              max={max}
              open={open === b}
              onToggle={() => setOpen(open === b ? null : b)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

/** Share of the space at which the meter turns amber, then red. */
const GETTING_FULL = 0.8;
const ALMOST_FULL = 0.9;

/**
 * How full the connection is: against the plan size typed into the
 * connection, or else against the drive space a MinIO server reports.
 */
function CapacityMeter({ conn, used, allCounted, partial }: { conn: Connection; used: number; allCounted: boolean; partial: boolean }) {
  const { t } = useTranslation();
  const disk = useUsage((s) => s.disk[conn.id]);

  let total: number;
  let taken: number;
  let label: string;
  let source: string;
  if (conn.capacity) {
    total = conn.capacity;
    source = t("usage.capacity.plan", { size: formatBytes(total) });
    if (!allCounted) {
      return (
        <MeterShell icon={<Gauge />} title={source}>
          <p className="text-xs text-muted-foreground">{t("usage.capacity.countFirst")}</p>
        </MeterShell>
      );
    }
    taken = used;
    label = t(partial ? "usage.capacity.usedAtLeast" : "usage.capacity.used", { used: formatBytes(taken), total: formatBytes(total) });
  } else if (disk) {
    total = disk.total;
    taken = disk.total - disk.free;
    source = t("usage.capacity.disk");
    label = t("usage.capacity.diskUsed", { used: formatBytes(taken), total: formatBytes(total) });
  } else {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2.5 text-xs text-muted-foreground">
        <span className="min-w-0 flex-1">{t("usage.capacity.unknown")}</span>
        <Button size="xs" variant="link" className="h-auto p-0" onClick={() => actions.editConnection(conn.id)}>
          {t("usage.capacity.addPlan")}
        </Button>
      </div>
    );
  }

  const share = total > 0 ? taken / total : 0;
  const level = share >= ALMOST_FULL ? "almost" : share >= GETTING_FULL ? "getting" : null;
  const free = Math.max(0, total - taken);
  return (
    <MeterShell icon={conn.capacity ? <Gauge /> : <HardDrive />} title={source} aside={formatShare(taken, total)}>
      <div
        role="meter"
        aria-label={source}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={Math.min(taken, total)}
        aria-valuetext={label}
        className="h-2 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn("h-full rounded-full", level === "almost" ? "bg-destructive" : level === "getting" ? "bg-warning" : "bg-primary")}
          style={{ width: `${Math.min(100, Math.max(taken > 0 ? 1.5 : 0, share * 100))}%` }}
        />
      </div>
      <p className="mt-1.5 flex flex-wrap justify-between gap-x-4 text-xs text-muted-foreground tabular">
        <span>{label}</span>
        <span>{t("usage.capacity.free", { size: formatBytes(free) })}</span>
      </p>
      {level && (
        <p className={cn("mt-2 flex items-center gap-1.5 text-xs font-medium", level === "almost" ? "text-destructive" : "text-warning")}>
          <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
          {t(level === "almost" ? "usage.capacity.almostFull" : "usage.capacity.gettingFull")}
        </p>
      )}
      {!conn.capacity && <p className="mt-1 text-xs text-muted-foreground">{t("usage.capacity.diskNote")}</p>}
    </MeterShell>
  );
}

function MeterShell({ icon, title, aside, children }: { icon: ReactNode; title: string; aside?: string; children: ReactNode }) {
  return (
    <div className="border-b px-4 py-3">
      <p className="mb-2 flex items-center gap-1.5 text-xs font-medium [&_svg]:size-3.5 [&_svg]:text-muted-foreground">
        {icon}
        <span className="flex-1">{title}</span>
        {aside && <span className="tabular">{aside}</span>}
      </p>
      {children}
    </div>
  );
}

function BucketRow({
  conn,
  bucket,
  usage,
  max,
  open,
  onToggle,
}: {
  conn: Connection;
  bucket: string;
  usage?: BucketUsage;
  max: number;
  open: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const progress = useUsage((s) => s.scans[usageKey(conn.id, bucket)]);
  const scan = useUsage((s) => s.scan);
  const stop = useUsage((s) => s.stop);
  const running = progress?.status === "running";
  const panelId = `usage-${conn.id}-${bucket}`;
  // Nothing to break down in an empty bucket.
  const expandable = !!usage && usage.objects > 0;

  return (
    <li>
      <div className="flex items-center gap-3 px-4 py-2.5">
        <button
          type="button"
          onClick={onToggle}
          disabled={!expandable}
          aria-expanded={expandable ? open : undefined}
          aria-controls={expandable ? panelId : undefined}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-md text-start outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-default"
        >
          <BucketIcon className="size-4 shrink-0 text-link" />
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-3">
              <span className="truncate text-sm font-medium" dir="auto">
                {bucket}
              </span>
              <span className="shrink-0 text-sm tabular">
                {running ? formatBytes(progress.bytes) : usage ? formatBytes(usage.bytes) : "—"}
              </span>
            </span>
            <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
              {usage && !running && (
                <span className="flex h-full" style={{ width: `${max ? Math.max(2, (usage.bytes / max) * 100) : 0}%` }}>
                  <StackedFill slices={slices(usage.byType)} total={usage.bytes} />
                </span>
              )}
              {running && <span className="block h-full w-1/3 animate-pulse rounded-full bg-primary/60" />}
            </span>
            <span className="mt-1 block text-xs text-muted-foreground tabular">
              <RowStatus usage={usage} progress={progress} />
            </span>
          </span>
          {expandable && (
            <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
          )}
        </button>
        {running ? (
          <Button size="sm" variant="ghost" onClick={() => stop(conn.id, bucket)}>
            <Square className="fill-current" /> {t("usage.stop")}
          </Button>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void scan(conn.id, bucket)}
            aria-label={t(usage ? "usage.rescanBucket" : "usage.scanBucket", { name: bucket })}
          >
            <RefreshCw /> {usage ? t("usage.rescan") : t("usage.scan")}
          </Button>
        )}
      </div>
      {expandable && open && (
        <div id={panelId}>
          <Breakdown conn={conn} bucket={bucket} usage={usage} />
        </div>
      )}
    </li>
  );
}

function RowStatus({ usage, progress }: { usage?: BucketUsage; progress?: ScanProgress }) {
  const { t } = useTranslation();
  if (progress?.status === "running") return <span role="status">{t("usage.counting", { objects: formatNumber(progress.objects) })}</span>;
  if (progress?.status === "error") return <span className="text-destructive">{t("usage.failedShort")}</span>;
  if (!usage) return <>{t("usage.notScanned")}</>;
  return (
    <>
      {t("usage.objects", { count: usage.objects, objects: formatNumber(usage.objects) })} · {formatAgo(usage.scannedAt)}
      {!usage.complete && <span className="text-warning"> · {t("usage.stopped")}</span>}
    </>
  );
}

function Breakdown({ conn, bucket, usage }: { conn: Connection; bucket: string; usage: BucketUsage }) {
  const { t } = useTranslation();
  const openBucket = useStore((s) => s.openBucket);
  const goToPath = useStore((s) => s.goToPath);
  const types = slices(usage.byType);
  const maxFolder = usage.byFolder[0]?.bytes ?? 0;

  const openFolder = (name: string) => {
    openBucket(conn.id, bucket);
    if (name) goToPath([name]);
  };

  return (
    <div className="grid gap-6 border-t bg-muted/30 px-4 py-5 md:grid-cols-[auto_1fr]">
      <div className="flex items-center gap-5 md:flex-col md:items-start">
        <Donut slices={types} total={usage.bytes} label={formatBytes(usage.bytes)} />
        <Legend slices={types} total={usage.bytes} className="grid-cols-1" />
      </div>

      <div className="min-w-0 space-y-6">
        <div>
          <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("usage.folders")}</h3>
          <ul className="space-y-1.5">
            {usage.byFolder.map((f) => (
              <li key={f.name}>
                <button
                  type="button"
                  onClick={() => openFolder(f.name)}
                  className="group block w-full rounded-md text-start outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring"
                >
                  <span className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <FolderOpen className="size-3.5 shrink-0 text-link" aria-hidden />
                      <span className="truncate group-hover:underline" dir="auto">
                        {f.name || t("usage.rootFiles")}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular">
                      {formatBytes(f.bytes)} · {formatShare(f.bytes, usage.bytes)}
                    </span>
                  </span>
                  <span className="mt-1 block h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <span
                      className="block h-full rounded-full bg-primary/70"
                      style={{ width: `${maxFolder ? Math.max(1.5, (f.bytes / maxFolder) * 100) : 0}%` }}
                    />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        {usage.largest.length > 0 && (
          <div>
            <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("usage.largest")}</h3>
            <ol className="space-y-1 text-sm">
              {usage.largest.map((o) => (
                <li key={o.key} className="flex items-baseline justify-between gap-3">
                  <span className="truncate font-mono text-xs" dir="ltr" title={o.key}>
                    {o.key}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular">{formatBytes(o.size)}</span>
                </li>
              ))}
            </ol>
          </div>
        )}

        {usage.byExt.length > 0 && (
          <div>
            <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("usage.extensions")}</h3>
            <ul className="flex flex-wrap gap-1.5">
              {usage.byExt.map((e) => (
                <li key={e.ext} className="rounded-md border bg-background px-2 py-0.5 text-xs tabular">
                  <span className="font-mono" dir="ltr">
                    {e.ext ? `.${e.ext}` : t("usage.noExt")}
                  </span>
                  <span className="ms-1.5 text-muted-foreground">{formatBytes(e.bytes)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Charts ────────────────────────────────────────────────────── */

/** The type colours are text-* classes; `bg-current` / `stroke="currentColor"` reuse them. */
const tint = (type: FileTypeKey) => FILE_TYPES[type].tint;

function StackedFill({ slices: list, total }: { slices: TypeSlice[]; total: number }) {
  return (
    <>
      {list.map((s) => (
        <span key={s.type} className={cn("h-full bg-current", tint(s.type))} style={{ width: `${total ? (s.bytes / total) * 100 : 0}%` }} />
      ))}
    </>
  );
}

function StackedBar({ slices: list, total, className }: { slices: TypeSlice[]; total: number; className?: string }) {
  return (
    <div className={cn("flex h-3 gap-px overflow-hidden rounded-full bg-muted", className)} aria-hidden>
      <StackedFill slices={list} total={total} />
    </div>
  );
}

function Legend({ slices: list, total, className }: { slices: TypeSlice[]; total: number; className?: string }) {
  const { t } = useTranslation();
  return (
    <ul className={cn("grid gap-x-6 gap-y-1.5 text-sm", className)}>
      {list.map((s) => (
        <li key={s.type} className="flex min-w-0 items-center gap-2">
          <span className={cn("size-2.5 shrink-0 rounded-sm bg-current", tint(s.type))} aria-hidden />
          <span className="min-w-0 flex-1 truncate">{t(`usage.types.${s.type}`)}</span>
          <span className="shrink-0 text-xs text-muted-foreground tabular">
            {formatBytes(s.bytes)} · {formatShare(s.bytes, total)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Donut({ slices: list, total, label }: { slices: TypeSlice[]; total: number; label: string }) {
  const { t } = useTranslation();
  const r = 42;
  const c = 2 * Math.PI * r;
  const gap = list.length > 1 ? 1.5 : 0;
  let offset = 0;
  return (
    <div className="relative size-36 shrink-0">
      <svg viewBox="0 0 100 100" className="size-full -rotate-90" role="img" aria-label={t("usage.chartLabel", { size: label })}>
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="12" className="stroke-muted" />
        {list.map((s) => {
          const len = total ? (s.bytes / total) * c : 0;
          const seg = (
            <circle
              key={s.type}
              cx="50"
              cy="50"
              r={r}
              fill="none"
              stroke="currentColor"
              strokeWidth="12"
              strokeDasharray={`${Math.max(0, len - gap)} ${c}`}
              strokeDashoffset={-offset}
              className={tint(s.type)}
            />
          );
          offset += len;
          return seg;
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-base font-semibold tabular">{label}</span>
        <span className="text-[11px] text-muted-foreground">{t("usage.inBucket")}</span>
      </div>
    </div>
  );
}
