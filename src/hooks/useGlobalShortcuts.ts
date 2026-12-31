import { useEffect } from "react";
import { actions } from "@/lib/actions";
import { hasMod } from "@/lib/platform";
import { useStore } from "@/store";
import { goUpKeepingFocus } from "@/components/explorer/FileViews";

/** A dialog, menu or palette is open: global shortcuts wait until it closes. */
function overlayOpen() {
  return !!document.querySelector(
    '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="menu"][data-state="open"]'
  );
}

function isTyping(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

/** App-wide shortcuts. List navigation keys live in the file list itself. */
export function useGlobalShortcuts(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      // The file list handles its own keys first and marks them handled.
      if (!hasMod(e) || e.altKey || e.defaultPrevented || overlayOpen()) return;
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
      else if (key === "arrowup" && !isTyping(e.target) && useStore.getState().screen === "explorer") run(goUpKeepingFocus);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}
