import { useEffect } from "react";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { useStore } from "@/store";

/**
 * Files dropped on the window go to the upload dialog, but only while a
 * bucket is open in the explorer; anywhere else a drop does nothing.
 */
export function useFileDrop() {
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let disposed = false;
    const canDrop = () => {
      const s = useStore.getState();
      return s.onboarded && s.screen === "explorer" && !!s.selectedConnectionId && !!s.selectedBucket;
    };
    void getCurrentWebviewWindow()
      .onDragDropEvent(({ payload }) => {
        const s = useStore.getState();
        if (payload.type === "enter" || payload.type === "over") {
          if (!s.dragOver && canDrop()) s.set({ dragOver: true });
        } else if (payload.type === "drop") {
          s.set({ dragOver: false });
          if (!canDrop() || payload.paths.length === 0) return;
          s.set({ pendingDropPaths: [...s.pendingDropPaths, ...payload.paths], showUpload: true });
        } else {
          s.set({ dragOver: false });
        }
      })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);
}
