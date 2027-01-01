import { useEffect } from "react";
import { DirectionProvider } from "@/components/ui/direction";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { useStore } from "@/store";
import { useAppearance } from "@/hooks/useAppearance";
import { useGlobalShortcuts } from "@/hooks/useGlobalShortcuts";
import { useFileDrop } from "@/hooks/useFileDrop";
import { useTransferEvents } from "@/hooks/useTransferEvents";
import { Sidebar } from "@/components/shell/Sidebar";
import { StatusBar } from "@/components/shell/StatusBar";
import { FileExplorer } from "@/components/explorer/FileExplorer";
import { ConnectionsScreen } from "@/components/connections/ConnectionsScreen";
import { SettingsScreen } from "@/components/settings/SettingsScreen";
import { UsageScreen } from "@/components/usage/UsageScreen";
import { Onboarding } from "@/components/onboarding/Onboarding";
import { Tour } from "@/components/onboarding/Tour";
import { Dialogs } from "@/components/dialogs/Dialogs";
import { TransfersPanel } from "@/components/transfers/TransfersPanel";
import { ErrorBoundary } from "@/components/common/ErrorBoundary";

/** After a crash: close every dialog and overlay so the app is usable again. */
function closeEverything() {
  useStore.getState().set({
    connectionDialog: null,
    createBucketFor: null,
    showNewFolder: false,
    showUpload: false,
    showPalette: false,
    showShortcuts: false,
    deleteTarget: null,
    removeConnectionTarget: null,
    tourStep: null,
  });
}

export default function App() {
  const { dir } = useAppearance();
  const onboarded = useStore((s) => s.onboarded);
  const screen = useStore((s) => s.screen);

  useGlobalShortcuts(onboarded);
  useFileDrop();
  useTransferEvents();
  useRestoreSession(onboarded);

  return (
    <DirectionProvider dir={dir}>
      <TooltipProvider delayDuration={400}>
        <ErrorBoundary onReset={closeEverything}>
          {onboarded ? (
            <div className="flex h-full">
              <Sidebar />
              <main className="flex min-w-0 flex-1 flex-col bg-background">
                <ErrorBoundary key={screen}>
                  {screen === "explorer" && <FileExplorer />}
                  {screen === "connections" && <ConnectionsScreen />}
                  {screen === "usage" && <UsageScreen />}
                  {screen === "settings" && <SettingsScreen />}
                </ErrorBoundary>
                <ErrorBoundary>
                  <TransfersPanel />
                </ErrorBoundary>
                <StatusBar />
              </main>
              <Tour />
            </div>
          ) : (
            <Onboarding />
          )}
          <Dialogs />
        </ErrorBoundary>
        <Toaster position={dir === "rtl" ? "bottom-left" : "bottom-right"} dir={dir} closeButton />
      </TooltipProvider>
    </DirectionProvider>
  );
}

/** On start: check every connection, and reopen the bucket that was open last. */
function useRestoreSession(onboarded: boolean) {
  useEffect(() => {
    if (!onboarded) return;
    const s = useStore.getState();
    for (const c of s.connections) void s.loadBuckets(c.id);
    if (s.selectedConnectionId && s.selectedBucket && s.connections.some((c) => c.id === s.selectedConnectionId)) {
      s.openBucket(s.selectedConnectionId, s.selectedBucket);
    }
    // Run once per start (and after onboarding finishes).
  }, [onboarded]);
}
