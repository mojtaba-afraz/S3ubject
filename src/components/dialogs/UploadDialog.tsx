import { useEffect, useRef, useState } from "react";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FileTypeIcon } from "@/components/common/icons";
import type { Connection } from "@/types";

type Status = "ready" | "uploading" | "done" | "skipped" | "failed";

interface Row {
  path: string;
  name: string;
  ext: string;
  size: number | null;
  /** A file with this name is already in the folder. */
  exists: boolean;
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

export function UploadDialog() {
  const { t } = useTranslation();
  const open = useStore((s) => s.showUpload);
  const pending = useStore((s) => s.pendingDropPaths);
  const set = useStore((s) => s.set);
  const loadFiles = useStore((s) => s.loadFiles);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const target = useRef<Target | null>(null);

  // Remember where the files go when the dialog opens.
  useEffect(() => {
    if (!open) return;
    const s = useStore.getState();
    const conn = s.connections.find((c) => c.id === s.selectedConnectionId);
    target.current = conn && s.selectedBucket ? { conn, bucket: s.selectedBucket, prefix: prefixOf(s.path) } : null;
  }, [open]);

  const addPaths = async (paths: string[]) => {
    const existing = new Set(
      useStore
        .getState()
        .listing.items.filter((i) => i.kind === "file")
        .map((i) => i.name)
    );
    const fresh = paths.filter((p) => !rows.some((r) => r.path === p));
    if (fresh.length === 0) return;
    const sizes = await s3.fileSizes(fresh).catch(() => fresh.map(() => null));
    setRows((prev) => [
      ...prev,
      ...fresh
        .filter((p) => !prev.some((r) => r.path === p))
        .map((path, i) => {
          const name = baseName(path);
          const dot = name.lastIndexOf(".");
          return {
            path,
            name,
            ext: dot > 0 ? name.slice(dot + 1).toLowerCase() : "",
            size: sizes[i] ?? null,
            exists: existing.has(name),
            replace: false,
            status: "ready" as Status,
          };
        }),
    ]);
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

  const todo = rows.filter((r) => r.status === "ready" || r.status === "failed");
  const toSend = todo.filter((r) => !r.exists || r.replace);
  const hasFailed = rows.some((r) => r.status === "failed");

  const start = async () => {
    const to = target.current;
    if (!to || toSend.length === 0) return;
    setBusy(true);
    for (const r of todo) if (r.exists && !r.replace) patch(r.path, { status: "skipped" });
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

  const location = target.current ? `${target.current.bucket}/${target.current.prefix}` : "";

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-lg" onInteractOutside={(e) => busy && e.preventDefault()} onEscapeKeyDown={(e) => busy && e.preventDefault()}>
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
                    {r.status === "failed" ? r.error : formatBytes(r.size)}
                    {r.exists && r.status === "ready" && <span className="text-warning"> · {t("dialogs.upload.exists")}</span>}
                  </p>
                </div>
                {r.exists && (r.status === "ready" || r.status === "failed") && (
                  <ToggleGroup
                    type="single"
                    size="sm"
                    variant="outline"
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
          <Button onClick={() => void start()} disabled={busy || toSend.length === 0}>
            {busy && <Loader2 className="animate-spin" />}
            {busy
              ? t("dialogs.upload.uploading")
              : hasFailed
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
  if (status === "uploading") return <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-label={t("dialogs.upload.uploading")} />;
  if (status === "done") return <CheckCircle2 className="size-4 shrink-0 text-success" aria-label={t("dialogs.upload.uploaded")} />;
  if (status === "failed") return <CircleAlert className="size-4 shrink-0 text-destructive" aria-label={t("dialogs.upload.failed")} />;
  if (status === "skipped") return <span className="text-xs text-muted-foreground">{t("dialogs.upload.skipped")}</span>;
  return null;
}
