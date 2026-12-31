import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { CheckCircle2, CircleAlert, FilePlus2, Loader2, X } from "lucide-react";
import { useStore, prefixOf } from "@/store";
import { s3 } from "@/lib/s3";
import { formatBytes } from "@/lib/format";
import { friendlyError } from "@/lib/errors";
import { notify } from "@/lib/notify";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FileTypeIcon } from "@/components/common/icons";
import type { Connection } from "@/types";

type Status = "ready" | "uploading" | "done" | "skipped" | "failed";

interface Row {
  path: string;
  name: string;
  ext: string;
  size: number | null;
  /** A file with this name is already in the folder; null = couldn't check. */
  exists: boolean | null;
  /** Still asking the server whether it exists. */
  checking: boolean;
  /** A folder: can't be uploaded yet. */
  dir: boolean;
  /** For an existing name: replace it, or leave it alone. */
  replace: boolean;
  status: Status;
  error?: string;
}

interface Target {
  conn: Connection;
  bucket: string;
  prefix: string;
}

const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p;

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
  const loadFiles = useStore((s) => s.loadFiles);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState<Target | null>(null);

  // Remember where the files go when the dialog opens.
  useEffect(() => {
    if (!open) return;
    setTarget(readTarget());
  }, [open]);

  const addPaths = async (paths: string[]) => {
    const fresh = paths.filter((p) => !rows.some((r) => r.path === p));
    if (fresh.length === 0) return;
    const to = readTarget();
    const infos = await s3.fileSizes(fresh).catch(() => fresh.map(() => ({ size: null, dir: false })));
    const added: Row[] = fresh.map((path, i) => {
      const name = baseName(path.replace(/[\\/]+$/, ""));
      const dot = name.lastIndexOf(".");
      const dir = infos[i]?.dir ?? false;
      return {
        path,
        name,
        ext: dir ? "" : dot > 0 ? name.slice(dot + 1).toLowerCase() : "",
        size: infos[i]?.size ?? null,
        exists: false,
        checking: !dir && !!to,
        dir,
        replace: false,
        status: "ready" as Status,
      };
    });
    setRows((prev) => [...prev, ...added.filter((a) => !prev.some((r) => r.path === a.path))]);
    // Ask the server, not the loaded listing: that may be partial or still loading.
    const check = added.filter((a) => a.checking);
    if (!to || check.length === 0) return;
    const found = await s3
      .objectsExist(
        to.conn,
        to.bucket,
        check.map((a) => to.prefix + a.name)
      )
      .catch(() => check.map(() => null));
    setRows((rs) =>
      rs.map((r) => {
        const i = check.findIndex((a) => a.path === r.path);
        return i < 0 ? r : { ...r, checking: false, exists: found[i] ?? null };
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
    if (busy) return;
    set({ showUpload: false, pendingDropPaths: [] });
    setRows([]);
  };

  const choose = async () => {
    const picked = await openDialog({ multiple: true, directory: false });
    if (!picked) return;
    await addPaths(Array.isArray(picked) ? picked : [picked]);
  };

  const patch = (path: string, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.path === path ? { ...r, ...p } : r)));

  /** A later row with the same name as an earlier one would replace it on the server. */
  const isDupe = (r: Row) => rows.findIndex((x) => x.name === r.name && !x.dir) < rows.indexOf(r);
  // exists === null (couldn't check) is treated like "exists": skipped unless the user picks Replace.
  const conflicted = (r: Row) => r.exists !== false;
  const todo = rows.filter((r) => (r.status === "ready" || r.status === "failed") && !r.dir && !isDupe(r));
  const toSend = todo.filter((r) => !conflicted(r) || r.replace);
  const checking = rows.some((r) => r.checking);
  const retrying = toSend.length > 0 && toSend.every((r) => r.status === "failed");

  const start = async () => {
    const to = target;
    if (!to || toSend.length === 0 || checking) return;
    setBusy(true);
    for (const r of todo) if (conflicted(r) && !r.replace) patch(r.path, { status: "skipped" });
    let ok = 0;
    let failed = 0;
    for (const r of toSend) {
      patch(r.path, { status: "uploading", error: undefined });
      try {
        await s3.uploadObject(to.conn, to.bucket, to.prefix + r.name, r.path);
        patch(r.path, { status: "done" });
        ok++;
      } catch (err) {
        patch(r.path, { status: "failed", error: friendlyError(err).message });
        failed++;
      }
    }
    setBusy(false);
    void loadFiles();
    if (ok) notify.success(t("dialogs.upload.summary", { count: ok }));
    if (failed) notify.error(t("dialogs.upload.someFailed", { count: failed }));
    else if (ok) {
      set({ showUpload: false });
      setRows([]);
    }
  };

  const location = target ? `${target.bucket}/${target.prefix}` : "";

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent
        className="sm:max-w-lg"
        closeDisabled={busy}
        onInteractOutside={(e) => busy && e.preventDefault()}
        onEscapeKeyDown={(e) => busy && e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{t("dialogs.upload.title")}</DialogTitle>
          <DialogDescription className="break-all">{t("dialogs.upload.body", { location })}</DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-3 rounded-lg border border-dashed p-3">
          <Button variant="outline" onClick={() => void choose()} disabled={busy}>
            <FilePlus2 /> {t("dialogs.upload.choose")}
          </Button>
          <span className="text-xs text-muted-foreground">{t("dialogs.upload.drop")}</span>
        </div>

        {rows.length === 0 ? (
          <p className="py-2 text-center text-sm text-muted-foreground">{t("dialogs.upload.empty")}</p>
        ) : (
          <ul className="-mx-1 max-h-72 space-y-0.5 overflow-y-auto px-1" aria-live="polite">
            {rows.map((r) => (
              <li key={r.path} className="flex min-h-9 items-center gap-2.5 rounded-md px-2 py-1 hover:bg-muted/60">
                <FileTypeIcon item={{ kind: "file", ext: r.ext }} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm" dir="auto" title={r.path}>
                    {r.name}
                  </p>
                  <p className={cn("text-xs", r.status === "failed" ? "text-destructive" : "text-muted-foreground")}>
                    {r.dir ? (
                      <span className="text-warning">{t("dialogs.upload.folder")}</span>
                    ) : isDupe(r) ? (
                      <span className="text-warning">{t("dialogs.upload.duplicate")}</span>
                    ) : (
                      <>
                        {r.status === "failed" ? r.error : formatBytes(r.size)}
                        {r.status === "ready" && r.checking && <span> · {t("dialogs.upload.checking")}</span>}
                        {r.status === "ready" && !r.checking && r.exists === true && (
                          <span className="text-warning"> · {t("dialogs.upload.exists")}</span>
                        )}
                        {r.status === "ready" && !r.checking && r.exists === null && (
                          <span className="text-warning"> · {t("dialogs.upload.unknown")}</span>
                        )}
                      </>
                    )}
                  </p>
                </div>
                {!r.dir && !isDupe(r) && !r.checking && conflicted(r) && (r.status === "ready" || r.status === "failed") && (
                  <ToggleGroup
                    type="single"
                    size="sm"
                    variant="outline"
                    aria-label={t("dialogs.upload.existsChoice", { name: r.name })}
                    value={r.replace ? "replace" : "skip"}
                    onValueChange={(v) => v && patch(r.path, { replace: v === "replace" })}
                    disabled={busy}
                  >
                    <ToggleGroupItem value="skip" className="h-7 px-2 text-xs">
                      {t("dialogs.upload.skip")}
                    </ToggleGroupItem>
                    <ToggleGroupItem value="replace" className="h-7 px-2 text-xs">
                      {t("dialogs.upload.replace")}
                    </ToggleGroupItem>
                  </ToggleGroup>
                )}
                <RowStatus status={r.status} />
                {(r.status === "ready" || r.status === "failed") && !busy && (
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => setRows((rs) => rs.filter((x) => x.path !== r.path))}
                    aria-label={t("dialogs.upload.remove", { name: r.name })}
                  >
                    <X />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}

        <DialogFooter className="items-center">
          {busy && <p className="me-auto text-xs text-muted-foreground">{t("dialogs.upload.busy")}</p>}
          <Button variant="outline" onClick={close} disabled={busy}>
            {rows.some((r) => r.status === "done") ? t("common.close") : t("common.cancel")}
          </Button>
          <Button onClick={() => void start()} disabled={busy || checking || toSend.length === 0}>
            {(busy || checking) && <Loader2 className="animate-spin" />}
            {busy
              ? t("dialogs.upload.uploading")
              : retrying
                ? t("dialogs.upload.retry", { count: toSend.length })
                : t("dialogs.upload.start", { count: toSend.length })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RowStatus({ status }: { status: Status }) {
  const { t } = useTranslation();
  if (status === "uploading")
    return <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-label={t("dialogs.upload.uploading")} />;
  if (status === "done") return <CheckCircle2 className="size-4 shrink-0 text-success" aria-label={t("dialogs.upload.uploaded")} />;
  if (status === "failed") return <CircleAlert className="size-4 shrink-0 text-destructive" aria-label={t("dialogs.upload.failed")} />;
  if (status === "skipped") return <span className="text-xs text-muted-foreground">{t("dialogs.upload.skipped")}</span>;
  return null;
}
