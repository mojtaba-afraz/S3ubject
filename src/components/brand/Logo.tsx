import { useId } from "react";
import { cn } from "@/lib/utils";

/** The S3ubject mark: a bucket of stored layers on the brand tile. */
export function LogoMark({ className, title }: { className?: string; title?: string }) {
  const id = useId();
  return (
    <svg
      viewBox="100 100 824 824"
      className={cn("size-6 shrink-0", className)}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <defs>
        <linearGradient id={`${id}bg`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3F8CFF" />
          <stop offset="1" stopColor="#0B4FC4" />
        </linearGradient>
      </defs>
      <rect x="100" y="100" width="824" height="824" rx="186" fill={`url(#${id}bg)`} />
      <path d="M298 392 L352 712 Q512 790 672 712 L726 392 Z" fill="#fff" fillOpacity="0.2" />
      <path
        d="M298 392 L352 712 Q512 790 672 712 L726 392"
        fill="none"
        stroke="#fff"
        strokeWidth="44"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path d="M322 534 Q512 600 702 534" fill="none" stroke="#fff" strokeOpacity="0.7" strokeWidth="32" strokeLinecap="round" />
      <path d="M340 630 Q512 690 684 630" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="32" strokeLinecap="round" />
      <ellipse cx="512" cy="392" rx="214" ry="66" fill="#0B4FC4" fillOpacity="0.35" stroke="#fff" strokeWidth="44" />
    </svg>
  );
}

/** "S3ubject" with the "S3" in the accent color. Always Latin, left to right. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span dir="ltr" className={cn("font-semibold tracking-tight", className)}>
      <span className="text-link">S3</span>
      <span>ubject</span>
    </span>
  );
}

export function Logo({ className, markClassName }: { className?: string; markClassName?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark className={markClassName} />
      <Wordmark />
    </span>
  );
}
