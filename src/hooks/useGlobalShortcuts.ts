import { useEffect } from "react";
import { actions } from "@/lib/actions";
import { hasMod } from "@/lib/platform";

/** A dialog, menu or palette is open: global shortcuts wait until it closes. */
function overlayOpen() {
  return !!document.querySelector(
    '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="menu"][data-state="open"]'
  );
}

/** App-wide shortcuts. List navigation keys live in the file list itself. */
export function useGlobalShortcuts(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (!hasMod(e) || e.altKey || overlayOpen()) return;
      const key = e.key.toLowerCase();
      const run = (fn: () => void) => {
        e.preventDefault();
        fn();
      };
      if (key === "k") run(actions.palette);
      else if (key === "/") run(actions.shortcuts);
      else if (key === "u") run(actions.upload);
      else if (key === "n" && e.shiftKey) run(actions.newFolder);
      else if (key === "n") run(actions.addConnection);
      else if (key === "f") run(actions.focusSearch);
      else if (key === "r") run(actions.refresh);
      else if (key === "1") run(() => actions.setView("list"));
      else if (key === "2") run(() => actions.setView("grid"));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}
