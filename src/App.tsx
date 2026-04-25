import React, { useEffect, useCallback } from "react";
import { useStore } from "@/store";

import { Onboarding } from "@/components/Onboarding";
import { Sidebar } from "@/components/Sidebar";
import { Toolbar } from "@/components/Toolbar";
import { StatusBar } from "@/components/StatusBar";
import { TourOverlay } from "@/components/TourOverlay";
import { ToastContainer } from "@/components/ui/Toast";

import { FileExplorer } from "@/components/screens/FileExplorer";
import { Connections } from "@/components/screens/Connections";
import { Account } from "@/components/screens/Account";

import { UploadModal } from "@/components/modals/UploadModal";
import { AddConnectionModal } from "@/components/modals/AddConnectionModal";
import { PreviewPanel } from "@/components/modals/PreviewPanel";
import { CommandPalette } from "@/components/modals/CommandPalette";
import { TweaksPanel } from "@/components/modals/TweaksPanel";
import { ShortcutsOverlay } from "@/components/modals/ShortcutsOverlay";

export default function App() {
  const {
    onboarded,
    screen,
    showUpload,
    setShowUpload,
    showAddConnection,
    setShowAddConnection,
    showCommandPalette,
    setShowCommandPalette,
    showShortcuts,
    setShowShortcuts,
    showTweaks,
    previewFile,
    setShowCommandPalette: openCmd,
    setShowUpload: openUpload,
    setShowAddConnection: openConn,
    setViewMode,
    setScreen,
    setSearchQuery,
  } = useStore();

  // Global keyboard shortcuts
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;

      if (e.key === "k" && meta) {
        e.preventDefault();
        openCmd(true);
        return;
      }
      if (e.key === "/" && meta) {
        e.preventDefault();
        useStore.getState().setShowShortcuts(true);
        return;
      }
      if (e.key === "u" && meta) {
        e.preventDefault();
        openUpload(true);
        return;
      }
      if (e.key === "n" && meta) {
        e.preventDefault();
        openConn(true);
        return;
      }
      if (e.key === "g" && meta) {
        e.preventDefault();
        setViewMode("grid");
        return;
      }
      if (e.key === "l" && meta) {
        e.preventDefault();
        setViewMode("list");
        return;
      }
      if (e.key === "f" && meta) {
        e.preventDefault();
        (document.querySelector("input[placeholder='Search…']") as HTMLInputElement)?.focus();
        return;
      }
    },
    [openCmd, openUpload, openConn, setViewMode]
  );

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      {/* Onboarding */}
      {!onboarded && <Onboarding />}

      {/* Main layout */}
      {onboarded && (
        <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>
          {/* Sidebar */}
          <Sidebar />

          {/* Main content column */}
          <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", minWidth: 0 }}>
            {/* Toolbar */}
            <Toolbar />

            {/* Screen + preview panel row */}
            <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>
              {/* Screen content */}
              <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
                {screen === "explorer" && <FileExplorer />}
                {screen === "connections" && <Connections />}
                {screen === "account" && <Account />}
              </div>

              {/* Preview panel (explorer only) */}
              {screen === "explorer" && previewFile && <PreviewPanel />}
            </div>

            {/* Status bar */}
            <StatusBar />
          </div>
        </div>
      )}

      {/* Modals */}
      {showUpload && <UploadModal onClose={() => setShowUpload(false)} />}
      {showAddConnection && <AddConnectionModal onClose={() => setShowAddConnection(false)} />}
      {showCommandPalette && <CommandPalette />}
      {showShortcuts && <ShortcutsOverlay />}
      {showTweaks && <TweaksPanel />}

      {/* Tour */}
      <TourOverlay />

      {/* Toasts */}
      <ToastContainer />
    </div>
  );
}
