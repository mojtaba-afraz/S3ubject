import { useEffect } from "react";
import i18n from "@/i18n";
import { events } from "@/lib/bindings";
import { transfers } from "@/lib/s3";
import { notify } from "@/lib/notify";
import { friendlyError } from "@/lib/errors";
import { prefixOf, useStore } from "@/store";
import { summarize, useTransfers, type TransferEvent } from "@/store/transfers";

/** How long events are collected before the store is updated. */
const FLUSH_MS = 100;

/**
 * Feeds the transfers store from the engine's events, once for the whole
 * app. Also tells the engine how many transfers may run at once, and says
 * when a batch has finished.
 */
export function useTransferEvents() {
  useEffect(() => {
    let disposed = false;
    const unlisten: Array<() => void> = [];
    let queue: TransferEvent[] = [];
    let timer: ReturnType<typeof setTimeout> | null = null;

    const flush = () => {
      timer = null;
      const batch = queue;
      queue = [];
      for (const e of batch) noteStarted(e);
      useTransfers.getState().apply(batch);
      announceFinished();
    };
    const push = (e: TransferEvent) => {
      queue.push(e);
      timer ??= setTimeout(flush, FLUSH_MS);
    };

    const listen = async () => {
      const subs = await Promise.all([
        events.transferBatchAdded.listen((e) => push({ type: "added", snapshot: e.payload })),
        events.transferChanged.listen((e) => push({ type: "changed", info: e.payload })),
        events.transfersProgress.listen((e) => push({ type: "progress", list: e.payload })),
        events.transfersRemoved.listen((e) => push({ type: "removed", ids: e.payload })),
      ]);
      if (disposed) subs.forEach((u) => u());
      else unlisten.push(...subs);
      // After listening, so nothing between the two is missed.
      const list = await transfers.list().catch(() => []);
      if (!disposed) useTransfers.getState().hydrate(list);
    };
    void listen();
    void transfers.setConcurrency(useStore.getState().transferConcurrency).catch(() => {});

    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      unlisten.forEach((u) => u());
    };
  }, []);
}

/**
 * Batches that started (or restarted, after Retry) and haven't been
 * announced as finished yet. Tracked from the events themselves: a small
 * file can be queued, sent and done within one flush, so comparing the
 * store before and after would miss it.
 */
const started = new Set<number>();

function noteStarted(e: TransferEvent) {
  if (e.type === "added") {
    if (e.snapshot.files.some((f) => !isFinished(f.state))) started.add(e.snapshot.batch.id);
  } else if (e.type === "changed") {
    if (!isFinished(e.info.state)) started.add(e.info.batch);
  } else if (e.type === "removed") {
    for (const id of e.ids) started.delete(id);
  }
}

const isFinished = (state: string) => state === "Done" || state === "Failed" || state === "Cancelled";

/** For batches that just finished: a toast, and a fresh listing if it shows what changed. */
function announceFinished() {
  const { batches } = useTransfers.getState();
  for (const id of [...started]) {
    const view = batches[id];
    if (!view) {
      started.delete(id);
      continue;
    }
    const sum = summarize(view);
    if (sum.status === "active") continue;
    started.delete(id);
    const { batch } = view;
    const upload = batch.direction === "Upload";
    if (upload) refreshIfShown(batch.connection_id, batch.bucket, batch.prefix);
    if (sum.status === "cancelled") continue;
    if (sum.doneFiles) notify.success(i18n.t(upload ? "transfers.uploaded" : "transfers.downloaded", { count: sum.doneFiles }));
    if (sum.failedFiles) {
      const err = sum.error ? friendlyError(sum.error) : null;
      notify.error(i18n.t("transfers.someFailed", { count: sum.failedFiles }), err?.details);
    }
  }
}

function refreshIfShown(connectionId: string, bucket: string, prefix: string) {
  const s = useStore.getState();
  if (s.screen === "explorer" && s.selectedConnectionId === connectionId && s.selectedBucket === bucket && prefixOf(s.path) === prefix) {
    void s.loadFiles();
  }
}
