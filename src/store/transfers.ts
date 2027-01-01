import { create } from "zustand";
import type { BatchInfo, BatchSnapshot, ProgressInfo, TransferInfo } from "@/lib/s3";

/** One batch as the panel shows it: its files, and how far the running ones are. */
export interface BatchView {
  batch: BatchInfo;
  files: Record<number, TransferInfo>;
  /** File ids in the order they were queued. */
  order: number[];
  /** Latest numbers for running files. */
  progress: Record<number, ProgressInfo>;
}

export type BatchStatus = "active" | "done" | "failed" | "cancelled";

export interface BatchSummary {
  status: BatchStatus;
  files: number;
  doneFiles: number;
  failedFiles: number;
  running: number;
  bytesTotal: number;
  bytesDone: number;
  bytesPerSecond: number;
  /** Seconds left at the current speed; null while nothing moves. */
  eta: number | null;
  /** The first error, for the row's message. */
  error: TransferInfo["error"];
}

export function summarize(view: BatchView): BatchSummary {
  const sum: BatchSummary = {
    status: "done",
    files: 0,
    doneFiles: 0,
    failedFiles: 0,
    running: 0,
    bytesTotal: 0,
    bytesDone: 0,
    bytesPerSecond: 0,
    eta: null,
    error: null,
  };
  let active = false;
  let cancelled = false;
  for (const id of view.order) {
    const f = view.files[id];
    if (!f) continue;
    // A folder marker ("photos/empty/") is not a file to the person reading the row.
    const counts = !f.key.endsWith("/");
    if (counts) sum.files++;
    sum.bytesTotal += f.bytes_total;
    if (f.state === "Done") {
      if (counts) sum.doneFiles++;
      sum.bytesDone += f.bytes_total;
    } else if (f.state === "Running") {
      active = true;
      sum.running++;
      const p = view.progress[id];
      sum.bytesDone += Math.min(p?.bytes_done ?? f.bytes_done, f.bytes_total);
      sum.bytesPerSecond += p?.bytes_per_second ?? 0;
    } else if (f.state === "Queued") {
      active = true;
    } else if (f.state === "Failed") {
      sum.failedFiles++;
      sum.error ??= f.error;
    } else if (f.state === "Cancelled") {
      cancelled = true;
    }
  }
  sum.status = active ? "active" : sum.failedFiles ? "failed" : cancelled ? "cancelled" : "done";
  if (active && sum.bytesPerSecond >= 1) sum.eta = Math.ceil((sum.bytesTotal - sum.bytesDone) / sum.bytesPerSecond);
  return sum;
}

interface TransfersState {
  batches: Record<number, BatchView>;
  /** Batch ids, oldest first. */
  order: number[];
  open: boolean;
  setOpen: (open: boolean) => void;
  /** Replaces everything with what the engine has (after a reload). */
  hydrate: (list: BatchSnapshot[]) => void;
  apply: (events: TransferEvent[]) => void;
}

export type TransferEvent =
  | { type: "added"; snapshot: BatchSnapshot }
  | { type: "changed"; info: TransferInfo }
  | { type: "progress"; list: ProgressInfo[] }
  | { type: "removed"; ids: number[] };

function view(snapshot: BatchSnapshot): BatchView {
  const files: Record<number, TransferInfo> = {};
  for (const f of snapshot.files) files[f.id] = f;
  return { batch: snapshot.batch, files, order: snapshot.files.map((f) => f.id), progress: {} };
}

export const useTransfers = create<TransfersState>()((set) => ({
  batches: {},
  order: [],
  open: false,
  setOpen: (open) => set({ open }),

  hydrate: (list) => {
    const batches: Record<number, BatchView> = {};
    for (const s of list) batches[s.batch.id] = view(s);
    set({ batches, order: list.map((s) => s.batch.id) });
  },

  // Events come in bursts (a folder of thousands of files), so they are
  // applied together: one copy of each touched batch per burst.
  apply: (events) =>
    set((state) => {
      const batches = { ...state.batches };
      let order = state.order;
      const copied = new Set<number>();
      const touch = (id: number) => {
        const b = batches[id];
        if (!b) return undefined;
        if (!copied.has(id)) {
          batches[id] = { ...b, files: { ...b.files }, progress: { ...b.progress } };
          copied.add(id);
        }
        return batches[id];
      };
      for (const e of events) {
        if (e.type === "added") {
          batches[e.snapshot.batch.id] = view(e.snapshot);
          copied.add(e.snapshot.batch.id);
          if (!order.includes(e.snapshot.batch.id)) order = [...order, e.snapshot.batch.id];
        } else if (e.type === "changed") {
          const b = touch(e.info.batch);
          if (!b) continue;
          b.files[e.info.id] = e.info;
          if (e.info.state !== "Running") delete b.progress[e.info.id];
        } else if (e.type === "progress") {
          for (const p of e.list) {
            const b = touch(p.batch);
            if (b && b.files[p.id]?.state === "Running") b.progress[p.id] = p;
          }
        } else {
          for (const id of e.ids) delete batches[id];
          order = order.filter((id) => !e.ids.includes(id));
        }
      }
      return { batches, order };
    }),
}));
