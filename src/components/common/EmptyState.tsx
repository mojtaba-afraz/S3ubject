import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { friendlyError } from "@/lib/errors";
import { cn } from "@/lib/utils";

export function EmptyState({
  icon,
  title,
  body,
  children,
  className,
}: {
  icon?: ReactNode;
  title: string;
  body?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex h-full flex-col items-center justify-center gap-3 p-8 text-center", className)}>
      {icon && (
        <div className="mb-1 flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground [&_svg]:size-6">
          {icon}
        </div>
      )}
      <h2 className="text-base font-semibold text-balance">{title}</h2>
      {body && <p className="max-w-sm text-sm text-pretty text-muted-foreground">{body}</p>}
      {children && <div className="mt-2 flex flex-wrap items-center justify-center gap-2">{children}</div>}
    </div>
  );
}

/** Plain-words error with the raw text one click away, and an optional retry. */
export function ErrorBlock({
  error,
  title,
  onRetry,
  className,
  compact,
}: {
  error: unknown;
  title?: string;
  onRetry?: () => void;
  className?: string;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { message, details } = friendlyError(error);
  return (
    <div
      role="alert"
      className={cn(
        "rounded-lg border border-destructive/30 bg-destructive/8 text-start",
        compact ? "p-3 text-xs" : "p-4 text-sm",
        className
      )}
    >
      <div className="flex gap-2.5">
        <AlertTriangle className={cn("mt-0.5 shrink-0 text-destructive", compact ? "size-3.5" : "size-4")} aria-hidden />
        <div className="min-w-0 flex-1 space-y-1">
          {title && <p className="font-medium">{title}</p>}
          <p className={title ? "text-muted-foreground" : undefined}>{message}</p>
          {open && (
            <pre className="mt-2 max-h-40 overflow-auto rounded-md bg-muted p-2 font-mono text-[11px] whitespace-pre-wrap text-muted-foreground select-text">
              {details}
            </pre>
          )}
          <div className="flex flex-wrap gap-1.5 pt-1">
            {onRetry && (
              <Button size="sm" variant="outline" onClick={onRetry}>
                {t("common.retry")}
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
              {open ? t("common.hideDetails") : t("common.details")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
