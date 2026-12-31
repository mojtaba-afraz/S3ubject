import { Folder } from "lucide-react";
import { cn } from "@/lib/utils";
import { FILE_TYPES, PROVIDERS, getFileType } from "@/lib/constants";
import type { FileItem, ProviderId } from "@/types";

/** A bucket outline matching the logo mark. */
export function BucketIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("size-4 shrink-0", className)}
      aria-hidden
    >
      <ellipse cx="12" cy="6.5" rx="8" ry="2.5" />
      <path d="M4 6.5 6 18.2c.3 1.6 3 2.8 6 2.8s5.7-1.2 6-2.8L20 6.5" />
      <path d="M5.1 12.5c1.6 1.1 4 1.7 6.9 1.7s5.3-.6 6.9-1.7" opacity=".6" />
    </svg>
  );
}

/** Colored monogram for a storage provider (not a trademark logo). */
export function ProviderBadge({ provider, className }: { provider: ProviderId; className?: string }) {
  const p = PROVIDERS[provider];
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-5 shrink-0 items-center justify-center rounded-[5px] text-[9px] font-bold tracking-tight text-white",
        className
      )}
      style={{ backgroundColor: p.color }}
    >
      {p.abbr}
    </span>
  );
}

export function FileTypeIcon({ item, className }: { item: Pick<FileItem, "kind" | "ext">; className?: string }) {
  if (item.kind === "folder") {
    return <Folder className={cn("size-4 shrink-0 fill-link/20 text-link", className)} aria-hidden />;
  }
  const type = FILE_TYPES[getFileType(item.ext)];
  const Icon = type.icon;
  return <Icon className={cn("size-4 shrink-0", type.tint, className)} aria-hidden />;
}
