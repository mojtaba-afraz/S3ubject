import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowUp, CheckCircle2, CircleAlert, CircleSlash, RotateCcw, Trash2, X } from "lucide-react";
import { transfers } from "@/lib/s3";
import { friendlyError } from "@/lib/errors";
import { formatBytes, formatDuration, formatNumber } from "@/lib/format";
import { notify } from "@/lib/notify";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { summarize, useTransfers, type BatchStatus, type BatchSummary, type BatchView } from "@/store/transfers";

type Filter = "all" | "active" | "done" | "failed";

const MATCHES: Record<Filter, (s: BatchStatus) => boolean> = {
  all: () => true,
  active: (s) => s === "active",
  done: (s) => s === "done",
  failed: (s) => s === "failed" || s === "cancelled",
};

/** Calls the engine; a failure here (not of the transfer) gets a toast. */
const run = (p: Promise<unknown>) => p.catch((err) => notify.error(friendlyError(err).message, friendlyError(err).details));

/** The drawer above the status bar: every batch, newest first. */
export function TransfersPanel() {
  const { t } = useTranslation();
  const open = useTransfers((s) => s.open);
  const setOpen = useTransfers((s) => s.setOpen);
  const batches = useTransfers((s) => s.batches);
  const order = useTransfers((s) => s.order);
  const [filter, setFilter] = useState<Filter>("all");

  if (!open) return null;

  const rows = [...order]
    .reverse()
    .map((id) => batches[id])
    .filter((b): b is BatchView => !!b)
    .map((view) => ({ view, sum: summarize(view) }));
  const shown = rows.filter((r) => MATCHES[filter](r.sum.status));
  const anyDone = rows.some((r) => r.sum.status === "done");

  return (
    <section aria-labelledby="transfers-title" className="flex h-64 shrink-0 flex-col border-t bg-card">
      <header className="flex h-10 shrink-0 items-center gap-2 border-b px-3">
        <h2 id="transfers-title" className="text-sm font-semibold">
          {t("transfers.title")}
        </h2>
        <ToggleGroup
          type="single"
          size="sm"
          variant="outline"
          value={filter}
          onValueChange={(v) => v && setFilter(v as Filter)}
          aria-label={t("transfers.filter")}
          className="ms-2"
        >
          {(["all", "active", "done", "failed"] as const).map((f) => (
            <ToggleGroupItem key={f} value={f} className="h-7 px-2 text-xs">
              {t(`transfers.filters.${f}`)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <div className="ms-auto flex items-center gap-1">
          <Button variant="ghost" size="sm" disabled={!anyDone} onClick={() => void run(transfers.clearFinished())}>
            {t("transfers.clearFinished")}
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={() => setOpen(false)} aria-label={t("transfers.hide")}>
            <X />
          </Button>
        </div>
      </header>
      {shown.length === 0 ? (
        <p className="m-auto text-sm text-muted-foreground">{rows.length ? t("transfers.emptyFilter") : t("transfers.empty")}</p>
      ) : (
        <ul className="min-h-0 flex-1 divide-y overflow-y-auto" aria-live="polite" aria-relevant="additions">
          {shown.map(({ view, sum }) => (
            <TransferRow key={view.batch.id} view={view} sum={sum} />
          ))}
        </ul>
      )}
    </section>
  );
}

function TransferRow({ view, sum }: { view: BatchView; sum: BatchSummary }) {
  const { t } = useTranslation();
  const { batch } = view;
  const name = batch.label;
  const upload = batch.direction === "Upload";
  const share = sum.bytesTotal > 0 ? sum.bytesDone / sum.bytesTotal : sum.files ? sum.doneFiles / sum.files : 1;
  const where = upload ? `${batch.bucket}/${batch.prefix}` : batch.local_root;

  return (
    <li className="flex items-center gap-3 px-3 py-2">
      <span
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-full",
          upload ? "bg-primary/10 text-primary" : "bg-success/10 text-success"
        )}
        aria-label={upload ? t("transfers.upload") : t("transfers.download")}
        role="img"
      >
        {upload ? <ArrowUp className="size-4" /> : <ArrowDown className="size-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <p className="truncate text-sm font-medium" dir="auto" title={where}>
            {name}
          </p>
          <p className="ms-auto shrink-0 text-xs text-muted-foreground tabular">
            <Detail sum={sum} />
          </p>
        </div>
        {sum.status === "active" ? (
          <div
            role="progressbar"
            aria-label={t("transfers.progressOf", { name })}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(share * 100)}
            className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-300"
              style={{ width: `${Math.max(2, share * 100)}%` }}
            />
          </div>
        ) : (
          <p className={cn("mt-0.5 truncate text-xs", sum.status === "failed" ? "text-destructive" : "text-muted-foreground")}>
            <Outcome sum={sum} />
          </p>
        )}
      </div>
      <RowActions id={batch.id} name={name} status={sum.status} />
    </li>
  );
}

/** Right side of the first line: sizes, speed, time left, files. */
function Detail({ sum }: { sum: BatchSummary }) {
  const { t } = useTranslation();
  const parts: string[] = [];
  if (sum.files > 1) parts.push(t("transfers.files", { done: sum.doneFiles, count: sum.files }));
  if (sum.status === "active") {
    if (sum.running === 0) parts.push(t("transfers.waiting"));
    else {
      parts.push(t("transfers.progress", { done: formatBytes(sum.bytesDone), total: formatBytes(sum.bytesTotal) }));
      if (sum.bytesPerSecond > 0) parts.push(t("transfers.speed", { size: formatBytes(sum.bytesPerSecond) }));
      if (sum.eta != null) parts.push(t("transfers.left", { time: formatDuration(sum.eta) }));
    }
  } else {
    parts.push(formatBytes(sum.bytesTotal));
  }
  return <>{parts.join(" · ")}</>;
}

/** The line under a finished batch. */
function Outcome({ sum }: { sum: BatchSummary }) {
  const { t } = useTranslation();
  if (sum.status === "done")
    return (
      <span className="inline-flex items-center gap-1">
        <CheckCircle2 className="size-3.5 text-success" aria-hidden /> {t("transfers.done")}
      </span>
    );
  if (sum.status === "cancelled")
    return (
      <span className="inline-flex items-center gap-1">
        <CircleSlash className="size-3.5" aria-hidden /> {t("transfers.cancelled")}
      </span>
    );
  const message = sum.error ? friendlyError(sum.error).message : t("errors.generic");
  return (
    <span className="inline-flex min-w-0 items-center gap-1" title={sum.error?.message}>
      <CircleAlert className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate">
        {sum.files > 1 ? `${t("transfers.failedFiles", { count: sum.failedFiles })} — ` : ""}
        {message}
      </span>
    </span>
  );
}

function RowActions({ id, name, status }: { id: number; name: string; status: BatchStatus }) {
  const { t } = useTranslation();
  const action = (label: string, icon: React.ReactNode, onClick: () => void) => (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-xs" onClick={onClick} aria-label={label}>
          {icon}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      {status === "active" && action(t("transfers.cancel", { name }), <X />, () => void run(transfers.cancel(id)))}
      {(status === "failed" || status === "cancelled") &&
        action(t("transfers.retry", { name }), <RotateCcw />, () => void run(transfers.retry(id)))}
      {status !== "active" && action(t("transfers.dismiss", { name }), <Trash2 />, () => void run(transfers.dismiss(id)))}
    </div>
  );
}

/** The status bar's part: what is moving, or what failed. Opens the drawer. */
export function TransfersSummary() {
  const { t } = useTranslation();
  const open = useTransfers((s) => s.open);
  const setOpen = useTransfers((s) => s.setOpen);
  const batches = useTransfers((s) => s.batches);
  const views = Object.values(batches);
  if (views.length === 0 && !open) return null;

  let up = 0;
  let down = 0;
  let speed = 0;
  let failed = 0;
  for (const v of views) {
    const sum = summarize(v);
    if (sum.status === "active") {
      if (v.batch.direction === "Upload") up++;
      else down++;
      speed += sum.bytesPerSecond;
    } else if (sum.status === "failed") failed++;
  }
  const parts: string[] = [];
  if (up) parts.push(`↑${formatNumber(up)}`);
  if (down) parts.push(`↓${formatNumber(down)}`);
  if (speed > 0) parts.push(t("transfers.speed", { size: formatBytes(speed) }));
  if (!up && !down) parts.push(failed ? t("transfers.failedBatches", { count: failed }) : t("transfers.title"));

  return (
    <button
      type="button"
      onClick={() => setOpen(!open)}
      aria-expanded={open}
      aria-label={open ? t("transfers.hide") : t("transfers.show")}
      className={cn(
        "flex h-5 items-center gap-1.5 rounded px-1.5 tabular hover:bg-muted hover:text-foreground",
        failed && !up && !down && "text-destructive",
        open && "bg-muted text-foreground"
      )}
    >
      {(up > 0 || down > 0) && <span className="size-1.5 animate-pulse rounded-full bg-primary" aria-hidden />}
      <span aria-live="polite">{parts.join(" · ")}</span>
    </button>
  );
}
