import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useStore } from "@/store";
import { s3, type ServerCapacity, type UsageEntry, type UsagePart } from "@/lib/s3";
import { getFileType, type FileTypeKey } from "@/lib/constants";
import { friendlyError } from "@/lib/errors";
import { notify } from "@/lib/notify";
import i18n from "@/i18n";

/** What fills one bucket. Only totals: no object list is kept. */
export interface BucketUsage {
  objects: number;
  bytes: number;
  byType: Partial<Record<FileTypeKey, UsageEntry>>;
  /** Biggest extensions first (at most TOP). */
  byExt: Array<UsageEntry & { ext: string }>;
  /** Biggest top-level folders first ("" = files at the root). */
  byFolder: Array<UsageEntry & { name: string }>;
  largest: Array<{ key: string; size: number }>;
  scannedAt: number;
  /** False when the scan was stopped before the end: the numbers are a floor. */
  complete: boolean;
}

export interface ScanProgress {
  status: "running" | "error";
  objects: number;
  bytes: number;
  error?: unknown;
}

const TOP = 10;
const LARGEST = 8;

export const usageKey = (connId: string, bucket: string) => `${connId}/${bucket}`;

/** Scans the user asked to stop; checked between stretches. */
const stopRequested = new Set<string>();

/** Providers whose servers may be MinIO, so their admin API is worth a try. */
const MAY_BE_MINIO = new Set(["minio", "custom"]);

interface UsageState {
  usage: Record<string, BucketUsage>;
  scans: Record<string, ScanProgress>;
  /** Drive space reported by the server, by connection id; null = it didn't say. */
  disk: Record<string, ServerCapacity | null>;
  checkDisk: (connId: string) => Promise<void>;
  scan: (connId: string, bucket: string) => Promise<void>;
  stop: (connId: string, bucket: string) => void;
}

const add = (into: Record<string, UsageEntry>, key: string, e: UsageEntry) => {
  const cur = (into[key] ??= { objects: 0, bytes: 0 });
  cur.objects += e.objects;
  cur.bytes += e.bytes;
};

const top = <K extends string>(m: Record<string, UsageEntry>, k: K, n = TOP) =>
  Object.entries(m)
    .map(([key, e]) => ({ [k]: key, ...e }) as UsageEntry & Record<K, string>)
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, n);

export const useUsage = create<UsageState>()(
  persist(
    (set, get) => ({
      usage: {},
      scans: {},
      disk: {},

      checkDisk: async (connId) => {
        const conn = useStore.getState().connections.find((c) => c.id === connId);
        if (!conn || !MAY_BE_MINIO.has(conn.provider)) return;
        let found: ServerCapacity | null = null;
        try {
          found = await s3.serverCapacity(conn);
        } catch {
          // Not knowing is fine: the plan size, if any, is used instead.
        }
        set((s) => ({ disk: { ...s.disk, [connId]: found } }));
      },

      scan: async (connId, bucket) => {
        const key = usageKey(connId, bucket);
        if (get().scans[key]?.status === "running") return;
        const conn = useStore.getState().connections.find((c) => c.id === connId);
        if (!conn) return;
        stopRequested.delete(key);

        const byExt: Record<string, UsageEntry> = {};
        const byFolder: Record<string, UsageEntry> = {};
        let largest: BucketUsage["largest"] = [];
        let objects = 0;
        let bytes = 0;
        let token: string | null = null;
        const progress = (p: Partial<ScanProgress>) =>
          set((s) => ({ scans: { ...s.scans, [key]: { status: "running", objects, bytes, ...p } } }));
        progress({});

        try {
          do {
            const part: UsagePart = await s3.scanUsage(conn, bucket, token);
            objects += part.objects;
            bytes += part.bytes;
            for (const [ext, e] of Object.entries(part.by_ext)) add(byExt, ext, e);
            for (const [name, e] of Object.entries(part.by_folder)) add(byFolder, name, e);
            largest = [...largest, ...part.largest].sort((a, b) => b.size - a.size).slice(0, LARGEST);
            token = part.continuation_token ?? null;
            progress({});
          } while (token && !stopRequested.has(key));
        } catch (error) {
          progress({ status: "error", error });
          notify.error(i18n.t("usage.failed", { name: bucket }), friendlyError(error).details);
          return;
        }

        const byType: BucketUsage["byType"] = {};
        for (const [ext, e] of Object.entries(byExt)) add(byType as Record<string, UsageEntry>, getFileType(ext), e);
        const result: BucketUsage = {
          objects,
          bytes,
          byType,
          byExt: top(byExt, "ext"),
          byFolder: top(byFolder, "name"),
          largest,
          scannedAt: Date.now(),
          complete: !token,
        };
        stopRequested.delete(key);
        set((s) => {
          const { [key]: _done, ...scans } = s.scans;
          return { usage: { ...s.usage, [key]: result }, scans };
        });
      },

      stop: (connId, bucket) => stopRequested.add(usageKey(connId, bucket)),
    }),
    {
      name: "s3ubject-usage",
      version: 1,
      // Running scans don't survive a restart; their results do.
      partialize: (s) => ({ usage: s.usage }),
    }
  )
);

// A removed connection takes its numbers with it.
function prune(connections: { id: string }[]) {
  const ids = new Set(connections.map((c) => c.id));
  const usage = useUsage.getState().usage;
  const kept = Object.fromEntries(Object.entries(usage).filter(([k]) => ids.has(k.slice(0, k.indexOf("/")))));
  if (Object.keys(kept).length !== Object.keys(usage).length) useUsage.setState({ usage: kept });
}
prune(useStore.getState().connections);
useStore.subscribe((s, prev) => {
  if (s.connections !== prev.connections) prune(s.connections);
});
