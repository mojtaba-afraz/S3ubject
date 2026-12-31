import { useEffect, useSyncExternalStore } from "react";
import { useStore } from "@/store";
import { LANGUAGES } from "@/i18n";
import i18n from "@/i18n";
import { isMac, supportsGlass } from "@/lib/platform";

const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

function useSystemDark() {
  return useSyncExternalStore(
    (cb) => {
      darkQuery.addEventListener("change", cb);
      return () => darkQuery.removeEventListener("change", cb);
    },
    () => darkQuery.matches
  );
}

/** "light" | "dark" after resolving "Match system". */
export function useResolvedTheme(): "light" | "dark" {
  const theme = useStore((s) => s.theme);
  const systemDark = useSystemDark();
  return theme === "system" ? (systemDark ? "dark" : "light") : theme;
}

/** Applies theme, accent, glass, language and direction to <html>. */
export function useAppearance() {
  const resolved = useResolvedTheme();
  const accent = useStore((s) => s.accent);
  const language = useStore((s) => s.language);
  const dir = LANGUAGES[language].dir;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", resolved === "dark");
    root.style.colorScheme = resolved;
  }, [resolved]);

  useEffect(() => {
    const root = document.documentElement;
    if (accent === "cobalt") delete root.dataset.accent;
    else root.dataset.accent = accent;
  }, [accent]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.glass = String(supportsGlass);
    root.dataset.platform = isMac ? "mac" : "other";
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = language;
    root.dir = dir;
    if (i18n.language !== language) void i18n.changeLanguage(language);
  }, [language, dir]);

  // Typed as both: Persian (RTL) is coming in S3UB-21.
  return { dir: dir as "ltr" | "rtl" };
}
