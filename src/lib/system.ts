import { open } from "@tauri-apps/plugin-shell";
import i18n from "@/i18n";
import { notify } from "@/lib/notify";
import { friendlyError } from "@/lib/errors";

/**
 * Clipboard and "open in the browser" can fail (permission, no handler).
 * These report the failure instead of failing silently.
 */

/** Copies text; shows `success` as a toast when given. Returns whether it worked. */
export async function copyText(text: string, success?: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    if (success) notify.success(success);
    return true;
  } catch (err) {
    notify.error(i18n.t("common.copyFailed"), friendlyError(err).details);
    return false;
  }
}

/** Opens a link in the default browser. */
export async function openExternal(url: string): Promise<boolean> {
  try {
    await open(url);
    return true;
  } catch (err) {
    notify.error(i18n.t("common.openFailed"), friendlyError(err).details);
    return false;
  }
}
