import { useTranslation } from "react-i18next";
import { useStore } from "@/store";
import { formatBytes } from "@/lib/format";
import { ProviderBadge } from "@/components/common/icons";

/** Real numbers only: what is loaded, what is selected, and where. */
export function StatusBar() {
  const { t } = useTranslation();
  const screen = useStore((s) => s.screen);
  const listing = useStore((s) => s.listing);
  const selected = useStore((s) => s.selected);
  const bucket = useStore((s) => s.selectedBucket);
  const conn = useStore((s) => s.connections.find((c) => c.id === s.selectedConnectionId));

  if (screen !== "explorer") return null;

  const files = listing.items.filter((i) => i.kind === "file");
  const total = files.reduce((sum, f) => sum + (f.size ?? 0), 0);
  const selectedSize = listing.items.filter((i) => selected.includes(i.key)).reduce((sum, f) => sum + (f.size ?? 0), 0);

  return (
    <footer className="flex h-7 shrink-0 items-center gap-3 border-t px-3 text-xs text-muted-foreground tabular">
      {conn && bucket ? (
        <>
          <span className="flex min-w-0 items-center gap-1.5">
            <ProviderBadge provider={conn.provider} className="size-3.5 text-[7px]" />
            <span className="truncate">{conn.name}</span>
          </span>
          <span aria-hidden>·</span>
          <span aria-live="polite">
            {t("statusbar.items", { count: listing.items.length })}
            {listing.nextToken && ` · ${t("statusbar.moreOnServer")}`}
          </span>
          {files.length > 0 && (
            <>
              <span aria-hidden>·</span>
              <span>{t("statusbar.size", { size: formatBytes(total) })}</span>
            </>
          )}
          {selected.length > 0 && (
            <span className="ms-auto font-medium text-foreground" aria-live="polite">
              {t("statusbar.selected", { count: selected.length })}
              {selectedSize > 0 && ` · ${formatBytes(selectedSize)}`}
            </span>
          )}
        </>
      ) : (
        <span>{t("statusbar.noBucket")}</span>
      )}
    </footer>
  );
}
