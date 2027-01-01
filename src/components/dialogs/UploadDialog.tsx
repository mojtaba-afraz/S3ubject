import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { FilePlus2, FolderPlus, Loader2, X } from "lucide-react";
import { useStore, prefixOf } from "@/store";
import { useTransfers } from "@/store/transfers";
import { s3, transfers, type UploadSource } from "@/lib/s3";
import { formatBytes } from "@/lib/format";
import { friendlyError } from "@/lib/errors";
import { notify } from "@/lib/notify";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FileTypeIcon } from "@/components/common/icons";
import type { Connection } from "@/types";

interface Row {
  path: string;
  name: string;
  ext: string;
  /** A folder: uploaded with everything in it. */
  dir: boolean;
  /** Bytes: of the file, or of everything in the folder. Null when unknown. */
  size: number | null;
  /** Files in a folder. */
  files?: number;
  /**
   * For a file: whether its name is taken (null = couldn't check). For a
   * folder: how many of its files are (null = couldn't check).
   */
  existing: number | boolean | null;
  /** Still asking the server or reading the folder. */
  checking: boolean;
  /** What is already there gets replaced, instead of left alone. */
  replace: boolean;
  /** A folder that couldn't be read. */
  error?: string;
}

interface Target {
  conn: Connection;
  bucket: string;
  prefix: string;
}

const baseName = (p: string) =>
  p
    .replace(/[\\/]+$/, "")
    .split(/[\\/]/)
    .pop() ?? p;

/** Where files go: the folder open right now. */
function readTarget(): Target | null {
  const s = useStore.getState();
  const conn = s.connections.find((c) => c.id === s.selectedConnectionId);
  return conn && s.selectedBucket ? { conn, bucket: s.selectedBucket, prefix: prefixOf(s.path) } : null;
}

export function UploadDialog() {
  const { t } = useTranslation();
  const open = useStore((s) => s.showUpload);
  const pending = useStore((s) => s.pendingDropPaths);
  const set = useStore((s) => s.set);
  const [rows, setRows] = useState<Row[]>([]);
  const [skipHidden, setSkipHidden] = useState(true);
  const [starting, setStarting] = useState(false);
  const [target, setTarget] = useState<Target | null>(null);
  // The latest list, for the async checks that finish after a change.
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  // Remember where the files go when the dialog opens.
  useEffect(() => {
    if (!open) return;
    setTarget(readTarget());
  }, [open]);

  const patch = (path: string, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.path === path ? { ...r, ...p } : r)));

  /** Reads a folder's size and how many of its files exist in the bucket. */
  const inspect = async (to: Target, path: string, hidden: boolean) => {
    try {
      const sum = await s3.inspectFolder(to.conn, to.bucket, to.prefix, path, hidden);
      patch(path, { checking: false, size: sum.bytes, files: sum.files, existing: sum.existing, error: undefined });
    } catch (err) {
      patch(path, { checking: false, error: friendlyError(err).message });
    }
  };

  const addPaths = async (paths: string[]) => {
    const fresh = paths.filter((p) => !rowsRef.current.some((r) => r.path === p));
    if (fresh.length === 0) return;
    const to = readTarget();
    const infos = await s3.fileSizes(fresh).catch(() => fresh.map(() => ({ size: null, dir: false })));
    const added: Row[] = fresh.map((path, i) => {
      const name = baseName(path);
      const dot = name.lastIndexOf(".");
      const dir = infos[i]?.dir ?? false;
      return {
        path,
        name,
        ext: dir ? "" : dot > 0 ? name.slice(dot + 1).toLowerCase() : "",
        dir,
        size: infos[i]?.size ?? null,
        existing: dir ? 0 : false,
        checking: !!to,
        replace: false,
      };
    });
    setRows((prev) => [...prev, ...added.filter((a) => !prev.some((r) => r.path === a.path))]);
    if (!to) return;

    for (const f of added.filter((a) => a.dir)) void inspect(to, f.path, skipHidden);
    // Ask the server, not the loaded listing: that may be partial or still loading.
    const files = added.filter((a) => !a.dir);
    if (files.length === 0) return;
    const found = await s3
      .objectsExist(
        to.conn,
        to.bucket,
        files.map((a) => to.prefix + a.name)
      )
      .catch(() => files.map(() => null));
    setRows((rs) =>
      rs.map((r) => {
        const i = files.findIndex((a) => a.path === r.path);
        return i < 0 ? r : { ...r, checking: false, existing: found[i] ?? null };
      })
    );
  };

  // Files dropped on the window (before or while the dialog is open).
  useEffect(() => {
    if (!open || pending.length === 0) return;
    const paths = pending;
    set({ pendingDropPaths: [] });
    void addPaths(paths);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pending]);

  const close = () => {
    set({ showUpload: false, pendingDropPaths: [] });
    setRows([]);
  };

  const choose = async (directory: boolean) => {
    const picked = await openDialog({ multiple: true, directory });
    if (!picked) return;
    await addPaths(Array.isArray(picked) ? picked : [picked]);
  };

  const toggleHidden = (hidden: boolean) => {
    setSkipHidden(hidden);
    const to = target;
    if (!to) return;
    for (const r of rows.filter((x) => x.dir)) {
      patch(r.path, { checking: true });
      void inspect(to, r.path, hidden);
    }
  };

  /** A later row with the same name as an earlier one would land on the same keys. */
  const isDupe = (r: Row) => rows.findIndex((x) => x.name === r.name && x.dir === r.dir) < rows.indexOf(r);
  // null (couldn't check) counts as "exists": left alone unless the user picks Replace.
  const conflicted = (r: Row) => (r.dir ? r.existing !== 0 : r.existing !== false);
  const usable = rows.filter((r) => !isDupe(r) && !r.error);
  // A file that exists is skipped unless replaced; a folder still uploads its new files.
  const toSend = usable.filter((r) => r.dir || !conflicted(r) || r.replace);
  const checking = rows.some((r) => r.checking);

  const start = async () => {
    const to = target;
    if (!to || toSend.length === 0 || checking) return;
    const sources: UploadSource[] = toSend.map((r) =>
      r.dir
        ? { type: "Folder", path: r.path, key_prefix: to.prefix, skip_hidden: skipHidden, replace_existing: r.replace }
        : { type: "File", path: r.path, key: to.prefix + r.name }
    );
    const label = toSend.length === 1 ? toSend[0].name : t("transfers.items", { count: toSend.length });
    setStarting(true);
    try {
      await transfers.upload(to.conn, to.bucket, to.prefix, label, sources);
      useTransfers.getState().setOpen(true);
      close();
    } catch (err) {
      const e = friendlyError(err);
      notify.error(t("transfers.startFailed"), e.details);
    } finally {
      setStarting(false);
    }
  };

  const location = target ? `${target.bucket}/${target.prefix}` : "";
  const anyFolder = rows.some((r) => r.dir);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("dialogs.upload.title")}</DialogTitle>
          <DialogDescription className="break-all">{t("dialogs.upload.body", { location })}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed p-3">
          <Button variant="outline" onClick={() => void choose(false)}>
            <FilePlus2 /> {t("dialogs.upload.choose")}
          </Button>
          <Button variant="outline" onClick={() => void choose(true)}>
            <FolderPlus /> {t("dialogs.upload.chooseFolder")}
          </Button>
          <span className="text-xs text-muted-foreground">{t("dialogs.upload.drop")}</span>
        </div>

        {rows.length === 0 ? (
          <p className="py-2 text-center text-sm text-muted-foreground">{t("dialogs.upload.empty")}</p>
        ) : (
          <ul className="-mx-1 max-h-72 space-y-0.5 overflow-y-auto px-1" aria-live="polite">
            {rows.map((r) => (
              <li key={r.path} className="flex min-h-9 items-center gap-2.5 rounded-md px-2 py-1 hover:bg-muted/60">
                <FileTypeIcon item={{ kind: r.dir ? "folder" : "file", ext: r.ext }} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm" dir="auto" title={r.path}>
                    {r.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    <RowNote row={r} dupe={isDupe(r)} />
                  </p>
                </div>
                {!isDupe(r) && !r.checking && !r.error && conflicted(r) && (
                  <ToggleGroup
                    type="single"
                    size="sm"
                    variant="outline"
                    aria-label={t("dialogs.upload.existsChoice", { name: r.name })}
                    value={r.replace ? "replace" : "skip"}
                    onValueChange={(v) => v && patch(r.path, { replace: v === "replace" })}
                  >
                    <ToggleGroupItem value="skip" className="h-7 px-2 text-xs">
                      {t("dialogs.upload.skip")}
                    </ToggleGroupItem>
                    <ToggleGroupItem value="replace" className="h-7 px-2 text-xs">
                      {t("dialogs.upload.replace")}
                    </ToggleGroupItem>
                  </ToggleGroup>
                )}
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => setRows((rs) => rs.filter((x) => x.path !== r.path))}
                  aria-label={t("dialogs.upload.remove", { name: r.name })}
                >
                  <X />
                </Button>
              </li>
            ))}
          </ul>
        )}

        {anyFolder && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={skipHidden}
              onChange={(e) => toggleHidden(e.target.checked)}
              className="size-4 accent-primary"
            />
            {t("dialogs.upload.skipHidden")}
          </label>
        )}

        <DialogFooter className="items-center">
          <Button variant="outline" onClick={close}>
            {t("common.cancel")}
          </Button>
          <Button onClick={() => void start()} disabled={starting || checking || toSend.length === 0}>
            {(starting || checking) && <Loader2 className="animate-spin" />}
            {t("dialogs.upload.start", { count: toSend.length })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The line under a row's name: size, and whether something is already there. */
function RowNote({ row: r, dupe }: { row: Row; dupe: boolean }) {
  const { t } = useTranslation();
  if (dupe) return <span className="text-warning">{t("dialogs.upload.duplicate")}</span>;
  if (r.error) return <span className="text-destructive">{r.error}</span>;
  const size = r.dir
    ? r.files != null
      ? t("dialogs.upload.folderSummary", { count: r.files, size: formatBytes(r.size) })
      : ""
    : formatBytes(r.size);
  let note: React.ReactNode = null;
  if (r.checking) note = <span> · {t(r.dir ? "dialogs.upload.reading" : "dialogs.upload.checking")}</span>;
  else if (r.existing === null) note = <span className="text-warning"> · {t("dialogs.upload.unknown")}</span>;
  else if (r.dir && typeof r.existing === "number" && r.existing > 0)
    note = <span className="text-warning"> · {t("dialogs.upload.folderExists", { count: r.existing })}</span>;
  else if (r.existing === true) note = <span className="text-warning"> · {t("dialogs.upload.exists")}</span>;
  return (
    <>
      {size}
      {note}
    </>
  );
}
