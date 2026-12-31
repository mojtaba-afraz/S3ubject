import { toast } from "sonner";
import i18n from "@/i18n";

/**
 * Toasts are for short confirmations. An error that needs action is shown
 * where it happened (inline); a toast is only a backup and keeps the raw
 * details one click away.
 */
export const notify = {
  success: (message: string) => toast.success(message),
  info: (message: string) => toast(message),
  error: (message: string, details?: string, opts: { persistent?: boolean } = {}) =>
    toast.error(message, {
      duration: opts.persistent ? Infinity : 8000,
      action: details
        ? {
            label: i18n.t("common.copyDetails"),
            onClick: () => void navigator.clipboard.writeText(details),
          }
        : undefined,
    }),
};
