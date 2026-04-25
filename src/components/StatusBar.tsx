import React from "react";
import { useStore } from "@/store";
import { Icon } from "./ui/Icon";

export function StatusBar() {
  const {
    connections,
    selectedConnectionId,
    selectedBucketId,
    selectedFiles,
    files,
    filesLoading,
    filesError,
    currentBuckets,
    refreshFiles,
  } = useStore();

  const conn = connections.find((c) => c.id === selectedConnectionId);
  const bucket = currentBuckets().find((b) => b.id === selectedBucketId);
  const fileCount = files.filter((f) => f.type === "file").length;
  const folderCount = files.filter((f) => f.type === "folder").length;
  const selCount = selectedFiles.size;

  return (
    <div
      data-tour="statusbar"
      style={{
        height: 30,
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        gap: 16,
        padding: "0 16px",
        background: "rgba(6,6,15,0.7)",
        backdropFilter: "blur(12px)",
        WebkitBackdropFilter: "blur(12px)",
        borderTop: "1px solid var(--glass-border)",
        fontSize: 11,
        color: "var(--t-lo)",
        fontFamily: "DM Mono",
      }}
    >
      {/* Connection status */}
      {conn && (
        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <div
            style={{
              width: 5,
              height: 5,
              borderRadius: "50%",
              background:
                conn.status === "connected"
                  ? "var(--green)"
                  : conn.status === "error"
                  ? "var(--red)"
                  : conn.status === "connecting"
                  ? "var(--amber)"
                  : "var(--t-lo)",
              boxShadow:
                conn.status === "connected"
                  ? "0 0 6px oklch(68% 0.18 155)"
                  : conn.status === "error"
                  ? "0 0 6px var(--red)"
                  : "none",
            }}
          />
          <span>{conn.name}</span>
        </div>
      )}

      {bucket && (
        <>
          <Sep />
          <span>{bucket.name}</span>
        </>
      )}

      {filesLoading ? (
        <>
          <Sep />
          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <div
              style={{
                width: 9,
                height: 9,
                border: "1.5px solid var(--glass-2)",
                borderTop: "1.5px solid var(--accent)",
                borderRadius: "50%",
                animation: "spin 0.8s linear infinite",
              }}
            />
            <span>Loading…</span>
          </div>
        </>
      ) : filesError ? (
        <>
          <Sep />
          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <Icon name="x" size={9} color="var(--red)" />
            <span style={{ color: "var(--red)" }}>Failed to load</span>
            <button
              onClick={refreshFiles}
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                color: "var(--accent)",
                fontSize: 11,
                fontFamily: "DM Mono",
                padding: 0,
              }}
            >
              Retry
            </button>
          </div>
        </>
      ) : (
        (fileCount > 0 || folderCount > 0) && (
          <>
            <Sep />
            <span>
              {fileCount} file{fileCount !== 1 ? "s" : ""}
              {folderCount > 0
                ? `, ${folderCount} folder${folderCount !== 1 ? "s" : ""}`
                : ""}
            </span>
          </>
        )
      )}

      {selCount > 0 && (
        <>
          <Sep />
          <span style={{ color: "var(--accent)" }}>{selCount} selected</span>
        </>
      )}

      <div style={{ flex: 1 }} />
      <span style={{ color: "var(--t-faint)" }}>S3ubject v0.1.0</span>
    </div>
  );
}

function Sep() {
  return (
    <span style={{ color: "var(--glass-border)", userSelect: "none" }}>·</span>
  );
}
