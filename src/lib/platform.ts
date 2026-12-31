/** The OS the app runs on, read once from the webview's user agent. */
const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;

export const isMac = /Macintosh|Mac OS X/.test(ua);
export const isWindows = /Windows/.test(ua);

/** Label of the main shortcut modifier: ⌘ on macOS, Ctrl elsewhere. */
export const modKey = isMac ? "⌘" : "Ctrl";

/** True when the platform's main modifier (⌘ / Ctrl) is held. */
export function hasMod(e: { metaKey: boolean; ctrlKey: boolean }) {
  return isMac ? e.metaKey : e.ctrlKey;
}

/**
 * macOS shows the window over the native vibrancy material
 * (tauri.conf.json → windowEffects), so the chrome can be glass there.
 */
export const supportsGlass = isMac;
