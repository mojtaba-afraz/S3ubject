import React, { useState, useRef, useEffect } from "react";
import { Modal } from "../ui/Modal";
import { Icon } from "../ui/Icon";
import { GlassButton } from "../ui/GlassButton";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { useStore } from "@/store";
import { s3 } from "@/lib/s3";
import { formatBytes } from "@/lib/format";

interface UploadEntry {
  id: string;
  name: string;
  size: string;
  localPath: string;
  progress: "pending" | "uploading" | "done" | "error";
  errorMsg?: string;
}

interface UploadModalProps {
  onClose: () => void;
}

export function UploadModal({ onClose }: UploadModalProps) {
  const [entries, setEntries] = useState<UploadEntry[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const dropRef = useRef<HTMLDivElement>(null);

  const {
    selectedConnectionId, selectedBucketId, path, connections,
    refreshFiles, addToast, pendingDropPaths, setPendingDropPaths,
  } = useStore();

  // Consume paths that were dropped before the modal mounted (e.g. dropped on the FileExplorer)
  useEffect(() => {
    if (pendingDropPaths.length > 0) {
      addPathsToEntries(pendingDropPaths);
      setPendingDropPaths([]);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Listen for native file drops while the modal is open via Tauri's drag-drop API
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    getCurrentWebviewWindow()
      .onDragDropEvent((event) => {
        const p = event.payload;
        if (p.type === "drop") {
          setDragging(false);
          const paths = "paths" in p ? (p.paths as string[]) : [];
          if (paths.length > 0) addPathsToEntries(paths);
        } else if (p.type === "enter" || p.type === "over") {
          setDragging(true);
        } else {
          setDragging(false);
        }
      })
      .then((fn) => { unlisten = fn; });
    return () => { unlisten?.(); };
  }, []); // setEntries / setDragging are stable React state setters

  function addPathsToEntries(paths: string[]) {
    setEntries((prev) => {
      const existing = new Set(prev.map((e) => e.localPath));
      const fresh: UploadEntry[] = paths
        .filter((p) => !existing.has(p))
        .map((p) => ({
          id: `${Date.now()}_${p}`,
          name: p.split(/[\\/]/).pop() ?? p,
          size: "—",
          localPath: p,
          progress: "pending",
        }));
      return [...prev, ...fresh];
    });
  }

  const conn = connections.find((c) => c.id === selectedConnectionId);
  const canUpload = !!conn && !!selectedBucketId;

  async function pickFiles() {
    try {
      const result = await openDialog({
        multiple: true,
        directory: false,
      });
      if (!result) return;
      const paths = Array.isArray(result) ? result : [result];
      addPathsToEntries(paths);
    } catch {
      // Dialog cancelled or not in Tauri context
    }
  }


  async function handleUpload() {
    if (!conn || !selectedBucketId || entries.length === 0) return;
    setUploading(true);

    const prefix = path.length > 0 ? path.join("/") + "/" : "";

    for (const entry of entries) {
      if (entry.progress === "done") continue;

      setEntries((prev) =>
        prev.map((e) => (e.id === entry.id ? { ...e, progress: "uploading" } : e))
      );

      const key = prefix + entry.name;

      try {
        await s3.uploadObject(conn, selectedBucketId, key, entry.localPath);
        setEntries((prev) =>
          prev.map((e) => (e.id === entry.id ? { ...e, progress: "done" } : e))
        );
      } catch (err) {
        setEntries((prev) =>
          prev.map((e) =>
            e.id === entry.id
              ? { ...e, progress: "error", errorMsg: String(err).replace(/^Error: /, "") }
              : e
          )
        );
      }
    }

    setUploading(false);
    await refreshFiles();
    addToast(
      `Uploaded ${entries.filter((e) => e.progress === "done").length} file${entries.length !== 1 ? "s" : ""}`
    );
  }

  function handleClose() {
    if (!uploading) {
      onClose();
    }
  }

  const doneCount = entries.filter((e) => e.progress === "done").length;
  const errorCount = entries.filter((e) => e.progress === "error").length;
  const allDone = entries.length > 0 && doneCount + errorCount === entries.length;

  return (
    <Modal
      title="Upload Files"
      subtitle={
        entries.length > 0
          ? `${doneCount}/${entries.length} complete${errorCount > 0 ? ` · ${errorCount} failed` : ""}`
          : canUpload
          ? `to ${selectedBucketId}${path.length > 0 ? "/" + path.join("/") : ""}`
          : undefined
      }
      onClose={handleClose}
      width={520}
    >
      {/* Destination info */}
      {!canUpload && (
        <div
          style={{
            padding: "10px 14px",
            background: "rgba(220,170,0,0.08)",
            border: "1px solid rgba(220,170,0,0.2)",
            borderRadius: 10,
            marginBottom: 16,
            fontSize: 12,
            color: "var(--amber)",
            fontFamily: "Plus Jakarta Sans",
          }}
        >
          Select a bucket in the Explorer before uploading.
        </div>
      )}

      {/* Drop zone */}
      <div
        ref={dropRef}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); }}
        onClick={pickFiles}
        style={{
          border: `2px dashed ${dragging ? "var(--accent-border)" : "var(--glass-border)"}`,
          borderRadius: 14,
          padding: "24px",
          textAlign: "center",
          marginBottom: 16,
          background: dragging ? "var(--accent-faint)" : "var(--glass-0)",
          transition: "all 200ms var(--ease)",
          cursor: "pointer",
        }}
      >
        <Icon
          name="upload"
          size={28}
          color={dragging ? "var(--accent)" : "var(--t-lo)"}
          style={{ margin: "0 auto 10px" }}
        />
        <p
          style={{
            fontSize: 13,
            fontWeight: 600,
            color: dragging ? "var(--t-hi)" : "var(--t-mid)",
            fontFamily: "Plus Jakarta Sans",
          }}
        >
          Drop files here or click to browse
        </p>
        <p
          style={{
            fontSize: 11,
            color: "var(--t-lo)",
            marginTop: 4,
            fontFamily: "Plus Jakarta Sans",
          }}
        >
          Any file type — max 5 GB per file
        </p>
      </div>

      {/* File list */}
      {entries.length > 0 && (
        <div
          style={{
            maxHeight: 220,
            overflow: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 8,
            marginBottom: 20,
          }}
        >
          {entries.map((entry) => (
            <UploadRow
              key={entry.id}
              entry={entry}
              onRemove={() =>
                setEntries((prev) => prev.filter((e) => e.id !== entry.id))
              }
              disabled={uploading}
            />
          ))}
        </div>
      )}

      <div style={{ display: "flex", gap: 8 }}>
        <GlassButton onClick={handleClose} style={{ flex: 1 }} disabled={uploading}>
          {allDone ? "Close" : "Cancel"}
        </GlassButton>
        {!allDone && (
          <GlassButton
            accent
            onClick={handleUpload}
            disabled={entries.length === 0 || uploading || !canUpload}
            style={{ flex: 2 }}
          >
            {uploading ? (
              <>
                <div
                  style={{
                    width: 14,
                    height: 14,
                    border: "2px solid rgba(255,255,255,0.3)",
                    borderTop: "2px solid #fff",
                    borderRadius: "50%",
                    animation: "spin 0.8s linear infinite",
                  }}
                />
                Uploading…
              </>
            ) : (
              <>
                <Icon name="upload" size={14} color="#fff" />
                Upload {entries.length > 0 ? `${entries.length} file${entries.length !== 1 ? "s" : ""}` : ""}
              </>
            )}
          </GlassButton>
        )}
      </div>
    </Modal>
  );
}

function UploadRow({
  entry,
  onRemove,
  disabled,
}: {
  entry: UploadEntry;
  onRemove: () => void;
  disabled: boolean;
}) {
  const statusColor =
    entry.progress === "done"
      ? "var(--green)"
      : entry.progress === "error"
      ? "var(--red)"
      : "var(--accent)";

  return (
    <div
      style={{
        padding: "10px 14px",
        background: "var(--glass-1)",
        border: `1px solid ${entry.progress === "error" ? "rgba(220,60,60,0.3)" : "var(--glass-border)"}`,
        borderRadius: 10,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          {entry.progress === "done" ? (
            <div
              style={{
                width: 18,
                height: 18,
                borderRadius: "50%",
                background: "oklch(68% 0.18 155 / 0.15)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Icon name="check" size={10} color="var(--green)" />
            </div>
          ) : entry.progress === "error" ? (
            <div
              style={{
                width: 18,
                height: 18,
                borderRadius: "50%",
                background: "rgba(220,60,60,0.15)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Icon name="x" size={10} color="var(--red)" />
            </div>
          ) : entry.progress === "uploading" ? (
            <div
              style={{
                width: 14,
                height: 14,
                border: "2px solid var(--glass-2)",
                borderTop: `2px solid ${statusColor}`,
                borderRadius: "50%",
                animation: "spin 0.8s linear infinite",
                flexShrink: 0,
              }}
            />
          ) : (
            <div
              style={{
                width: 14,
                height: 14,
                border: "2px solid var(--glass-2)",
                borderRadius: "50%",
                flexShrink: 0,
              }}
            />
          )}

          <div style={{ minWidth: 0 }}>
            <span
              style={{
                fontSize: 12,
                color: "var(--t-hi)",
                fontFamily: "Plus Jakarta Sans",
                fontWeight: 500,
                display: "block",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {entry.name}
            </span>
            {entry.progress === "error" && entry.errorMsg && (
              <span
                style={{
                  fontSize: 10,
                  color: "var(--red)",
                  fontFamily: "Plus Jakarta Sans",
                  display: "block",
                  marginTop: 2,
                }}
              >
                {entry.errorMsg}
              </span>
            )}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
          {entry.size !== "—" && (
            <span style={{ fontSize: 11, color: "var(--t-lo)", fontFamily: "DM Mono" }}>
              {entry.size}
            </span>
          )}
          {!disabled && entry.progress !== "uploading" && (
            <button
              onClick={onRemove}
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                color: "var(--t-lo)",
                padding: 2,
                display: "flex",
              }}
            >
              <Icon name="x" size={12} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
