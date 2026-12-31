import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy, ExternalLink, Link2, Loader2, Trash2, X } from "lucide-react";
import { useStore } from "@/store";
import { s3 } from "@/lib/s3";
import { formatBytes, formatDateTime, formatNumber, isolate } from "@/lib/format";
import { getFileType, NO_TEXT_PREVIEW_EXTS, TEXT_PREVIEW_BYTES, TEXT_PREVIEW_TYPES } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { FileTypeIcon } from "@/components/common/icons";
import { itemActions } from "./itemActions";
import { copyText } from "@/lib/system";
import type { FileItem } from "@/types";

type Preview =
  | { kind: "none" }
  | { kind: "loading" }
  | { kind: "image"; url: string }
  | { kind: "text"; text: string; truncated: boolean }
  | { kind: "error" };

/** Loads a preview for the item, and drops it when the item or bucket changes. */
function usePreview(item: FileItem | null): Preview {
  const conn = useStore((s) => s.connections.find((c) => c.id === s.selectedConnectionId));
  const bucket = useStore((s) => s.selectedBucket);
  const [preview, setPreview] = useState<Preview>({ kind: "none" });

  useEffect(() => {
    if (!item || item.kind !== "file" || !conn || !bucket) {
      setPreview({ kind: "none" });
      return;
    }
    const type = getFileType(item.ext);
    const isImage = type === "image" && item.ext !== "heic";
    const isText = TEXT_PREVIEW_TYPES.includes(type) && !NO_TEXT_PREVIEW_EXTS.includes(item.ext);
    if (!isImage && !isText) {
      setPreview({ kind: "none" });
      return;
    }
    let cancelled = false;
    setPreview({ kind: "loading" });
    const load = isImage
      ? s3.getPresignedUrl(conn, bucket, item.key, 600).then((url) => ({ kind: "image" as const, url }))
      : s3.previewText(conn, bucket, item.key, TEXT_PREVIEW_BYTES).then((r) => ({ kind: "text" as const, ...r }));
    load.then(
      (p) => !cancelled && setPreview(p),
      () => !cancelled && setPreview({ kind: "error" })
    );
    return () => {
      cancelled = true;
    };
    // etag/modified: reload when the file itself changed (e.g. replaced by an upload).
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the fields above, not the item object, which is new on every listing
  }, [item?.key, item?.kind, item?.ext, item?.etag, item?.modified, conn, bucket]);

  return preview;
}

export function DetailsPanel({ className }: { className?: string }) {
  const { t } = useTranslation();
  const set = useStore((s) => s.set);
  const selected = useStore((s) => s.selected);
  const items = useStore((s) => s.listing.items);
  const bucket = useStore((s) => s.selectedBucket);
  const item = selected.length === 1 ? (items.find((i) => i.key === selected[0]) ?? null) : null;
  const preview = usePreview(item);

  return (
    <aside aria-label={t("details.title")} className={cn("flex w-80 shrink-0 flex-col border-s bg-background", className)}>
      <div className="flex h-10 shrink-0 items-center justify-between border-b ps-4 pe-2">
        <h2 className="text-sm font-semibold">{t("details.title")}</h2>
        <Button variant="ghost" size="icon-xs" onClick={() => set({ detailsOpen: false })} aria-label={t("details.close")}>
          <X />
        </Button>
      </div>

      {!item ? (
        <div className="space-y-1 p-4 text-sm text-muted-foreground">
          <p>{selected.length > 1 ? t("statusbar.selected", { count: selected.length }) : t("details.selectHint")}</p>
          {selected.length > 1 && <p className="text-xs">{t("explorer.actions.deleteManySoon")}</p>}
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="flex items-start gap-3 p-4">
            <FileTypeIcon item={item} className="mt-0.5 size-8 stroke-[1.4]" />
            <div className="min-w-0">
              <h3 className="font-medium break-all" dir="auto">
                {item.name}
              </h3>
              <p className="text-xs text-muted-foreground">
                {item.kind === "folder" ? t("explorer.folder") : (item.ext.toUpperCase() || "—") + " · " + formatBytes(item.size)}
              </p>
            </div>
          </div>

          {item.kind === "file" && (
            <>
              <PreviewBox preview={preview} name={item.name} />
              <div className="flex flex-wrap gap-1.5 px-4 pb-4">
                <Button size="sm" variant="outline" onClick={() => void itemActions.openInBrowser(item)}>
                  <ExternalLink /> {t("explorer.actions.openInBrowser")}
                </Button>
                <Button size="sm" variant="outline" onClick={() => void itemActions.copyLink(item)}>
                  <Link2 /> {t("explorer.actions.copyLink")}
                </Button>
                <Button size="sm" variant="destructive" onClick={() => itemActions.askDelete(item)}>
                  <Trash2 /> {t("explorer.actions.delete")}
                </Button>
              </div>
            </>
          )}

          <dl className="space-y-3 border-t p-4 text-xs">
            <Field label={t("details.key")} value={item.key} mono copy />
            <Field label={t("details.location")} value={`s3://${bucket}/${item.key}`} mono copy />
            {item.kind === "file" && (
              <>
                <Field
                  label={t("details.size")}
                  value={
                    item.size == null
                      ? "—"
                      : item.size < 1024
                        ? formatBytes(item.size)
                        : `${formatBytes(item.size)} (${isolate(`${formatNumber(item.size)} B`)})`
                  }
                />
                <Field label={t("details.modified")} value={formatDateTime(item.modified)} />
                {item.storageClass && <Field label={t("details.storageClass")} value={item.storageClass} mono />}
                {item.etag && <Field label={t("details.etag")} value={item.etag} mono copy />}
              </>
            )}
          </dl>
          {item.kind === "folder" && <p className="px-4 pb-4 text-xs text-muted-foreground">{t("details.folderBody")}</p>}
        </div>
      )}
    </aside>
  );
}

function PreviewBox({ preview, name }: { preview: Preview; name: string }) {
  const { t } = useTranslation();
  const box = "mx-4 mb-3 overflow-hidden rounded-lg border bg-muted/50";
  if (preview.kind === "loading")
    return (
      <div className={cn(box, "flex h-40 items-center justify-center text-muted-foreground")}>
        <Loader2 className="size-5 animate-spin" aria-label={t("common.loading")} />
      </div>
    );
  if (preview.kind === "image")
    return (
      <div
        className={cn(
          box,
          "flex max-h-64 items-center justify-center bg-[repeating-conic-gradient(var(--muted)_0_25%,transparent_0_50%)] bg-[length:16px_16px]"
        )}
      >
        <img src={preview.url} alt={t("details.imageAlt", { name })} className="max-h-64 w-full object-contain" />
      </div>
    );
  if (preview.kind === "text")
    return (
      <div className={box}>
        <pre
          className="max-h-64 overflow-auto p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] select-text"
          dir="ltr"
        >
          {preview.text}
        </pre>
        {preview.truncated && (
          <p className="border-t px-3 py-1.5 text-[11px] text-muted-foreground">
            {t("details.previewTruncated", { size: formatBytes(TEXT_PREVIEW_BYTES) })}
          </p>
        )}
      </div>
    );
  if (preview.kind === "error") return <p className="mx-4 mb-3 text-xs text-destructive">{t("details.previewFailed")}</p>;
  return null;
}

function Field({ label, value, mono, copy }: { label: string; value: string; mono?: boolean; copy?: boolean }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <dt className="mb-0.5 text-muted-foreground">{label}</dt>
      <dd className="group/f flex items-start gap-1">
        <span
          className={cn("min-w-0 flex-1 break-all select-text", mono && "font-mono text-[11px] rtl:text-right")}
          dir={mono ? "ltr" : undefined}
        >
          {value}
        </span>
        {copy && (
          <Button
            variant="ghost"
            size="icon-xs"
            className="-mt-1 shrink-0"
            aria-label={`${t("common.copy")} ${label}`}
            onClick={async () => {
              if (!(await copyText(value))) return;
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? <Check className="text-success" /> : <Copy />}
            {copied && (
              <span className="sr-only" role="status">
                {t("common.copied")}
              </span>
            )}
          </Button>
        )}
      </dd>
    </div>
  );
}
