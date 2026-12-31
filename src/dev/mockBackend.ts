/**
 * Fake Tauri backend for working on the UI in a plain browser
 * (`pnpm dev`, then open http://localhost:1420). Loaded only in dev builds
 * when no real Tauri runtime is present, so it never ships in the app.
 * Holds a small in-memory bucket tree; nothing touches a real server.
 */
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";

type Obj = { key: string; size: number; last_modified: string };

const day = 86_400_000;
const at = (daysAgo: number) => new Date(Date.now() - daysAgo * day).toISOString();

const buckets: Record<string, Obj[]> = {
  "media-assets": [
    { key: "brand/logo.svg", size: 4_812, last_modified: at(2) },
    { key: "brand/hero.png", size: 1_284_330, last_modified: at(9) },
    { key: "videos/intro.mp4", size: 48_230_112, last_modified: at(30) },
    { key: "docs/README.md", size: 2_140, last_modified: at(0) },
    { key: "docs/config.json", size: 860, last_modified: at(1) },
    { key: "report-2026-q4.pdf", size: 3_402_118, last_modified: at(4) },
    { key: "export.csv", size: 92_004, last_modified: at(6) },
    { key: "backup-12-30.tar.gz", size: 734_003_200, last_modified: at(1) },
    { key: "notes.txt", size: 312, last_modified: at(12) },
  ],
  "app-backups": [{ key: "db/2026-12-30.sql.gz", size: 120_400_000, last_modified: at(1) }],
  logs: [],
};

function list(bucket: string, prefix = "") {
  const objects: Obj[] = [];
  const prefixes = new Set<string>();
  for (const o of buckets[bucket] ?? []) {
    if (!o.key.startsWith(prefix)) continue;
    const rest = o.key.slice(prefix.length);
    const slash = rest.indexOf("/");
    if (slash >= 0) prefixes.add(prefix + rest.slice(0, slash + 1));
    else if (rest) objects.push({ ...o, e_tag: `"${o.key.length.toString(16).padStart(32, "a")}"`, storage_class: "STANDARD" } as Obj);
  }
  return { objects, prefixes: [...prefixes].sort() };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function installMockBackend() {
  mockWindows("main");
  mockIPC(
    async (cmd, raw) => {
      const args = (raw ?? {}) as Record<string, string>;
      await wait(250);
      switch (cmd) {
        case "test_connection": {
          // Keys starting with "wrong" fail the way MinIO does (note the 403).
          const draft = (raw as { draft?: { access_key?: string } } | undefined)?.draft;
          if (draft?.access_key?.startsWith("wrong"))
            throw {
              kind: "InvalidCredentials",
              message:
                "service error: unhandled error (InvalidAccessKeyId): The Access Key Id you provided does not exist in our records. (status code: 403)",
            };
          return Object.keys(buckets).map((name, i) => ({ name, creation_date: at(100 + i * 40) }));
        }
        case "list_buckets":
          return Object.keys(buckets).map((name, i) => ({ name, creation_date: at(100 + i * 40) }));
        case "list_objects":
          return list(args.bucket, args.prefix ?? "");
        case "save_credentials":
        case "delete_credentials":
          return null;
        case "has_credentials":
          return true;
        case "create_bucket":
          buckets[args.name] = [];
          return null;
        case "create_folder":
          buckets[args.bucket].push({ key: args.key.replace(/\/?$/, "/"), size: 0, last_modified: at(0) });
          return null;
        case "delete_object":
          buckets[args.bucket] = buckets[args.bucket].filter((o) => o.key !== args.key);
          return null;
        case "get_presigned_url":
          return `https://example.invalid/${args.bucket}/${args.key}?X-Amz-Expires=3600`;
        case "preview_object_text":
          return { text: `# ${args.key}\n\nSample text preview from the mock backend.\n`, truncated: false };
        case "file_sizes":
          return (args.paths as unknown as string[]).map((p) => ({ size: p.endsWith("/") ? null : 12_345, dir: p.endsWith("/") }));
        case "scan_usage": {
          // Two stretches, so the progress line shows up.
          const all = (buckets[args.bucket] ?? []).filter((o) => !o.key.endsWith("/"));
          const half = Math.ceil(all.length / 2);
          const second = args.continuationToken === "half";
          const objs = second ? all.slice(half) : all.slice(0, half);
          await wait(700);
          const by_ext: Record<string, { objects: number; bytes: number }> = {};
          const by_folder: Record<string, { objects: number; bytes: number }> = {};
          for (const o of objs) {
            const name = o.key.split("/").pop() ?? o.key;
            const dot = name.lastIndexOf(".");
            const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
            const folder = o.key.includes("/") ? o.key.split("/")[0] : "";
            for (const [m, k] of [
              [by_ext, ext],
              [by_folder, folder],
            ] as const) {
              m[k] ??= { objects: 0, bytes: 0 };
              m[k].objects++;
              m[k].bytes += o.size;
            }
          }
          return {
            objects: objs.length,
            bytes: objs.reduce((n, o) => n + o.size, 0),
            by_ext,
            by_folder,
            largest: [...objs]
              .sort((a, b) => b.size - a.size)
              .slice(0, 8)
              .map((o) => ({ key: o.key, size: o.size })),
            continuation_token: second || all.length < 2 ? null : "half",
          };
        }
        case "server_capacity":
          return { total: 64 * 1024 ** 3, free: 41 * 1024 ** 3 };
        case "objects_exist":
          return (args.keys as unknown as string[]).map((k) => (buckets[args.bucket] ?? []).some((o) => o.key === k));
        case "plugin:app|version":
          return "0.1.0";
        default:
          return null;
      }
    },
    { shouldMockEvents: true }
  );
}
