import React, { useState } from "react";
import { Icon } from "../ui/Icon";
import { GlassButton } from "../ui/GlassButton";
import { useStore } from "@/store";
import { s3 } from "@/lib/s3";
import { getFileType } from "@/lib/constants";
import { open } from "@tauri-apps/plugin-shell";
import type { FileItem } from "@/types";

export function PreviewPanel() {
  const {
    previewFile,
    setPreviewFile,
    deleteFile,
    addToast,
    selectedConnectionId,
    selectedBucketId,
    connections,
  } = useStore();

  const [actionLoading, setActionLoading] = useState<"download" | "copyUrl" | "delete" | null>(
    null
  );

  if (!previewFile) return null;

  const conn = connections.find((c) => c.id === selectedConnectionId);
  const s3Key = previewFile.s3Key ?? previewFile.name;

  async function handleDownload() {
    if (!conn || !selectedBucketId) return;
    setActionLoading("download");
    try {
      const url = await s3.getPresignedUrl(conn, selectedBucketId, s3Key, 3600);
      await open(url);
      addToast(`Downloading ${previewFile!.name}`);
    } catch (err) {
      addToast(`Download failed: ${String(err)}`, "error");
    } finally {
      setActionLoading(null);
    }
  }

  async function handleCopyUrl() {
    if (!conn || !selectedBucketId) return;
    setActionLoading("copyUrl");
    try {
      const url = await s3.getPresignedUrl(conn, selectedBucketId, s3Key, 3600);
      await navigator.clipboard.writeText(url);
      addToast("Presigned URL copied");
    } catch {
      await navigator.clipboard.writeText(`s3://${selectedBucketId}/${s3Key}`);
      addToast("S3 path copied");
    } finally {
      setActionLoading(null);
    }
  }

  async function handleDelete() {
    if (!s3Key) return;
    setActionLoading("delete");
    try {
      await deleteFile(s3Key);
      addToast(`Deleted ${previewFile!.name}`, "error");
    } catch (err) {
      addToast(`Delete failed: ${String(err)}`, "error");
      setActionLoading(null);
    }
  }

  return (
    <div
      className="animate-slide-left"
      style={{
        width: 300,
        flexShrink: 0,
        display: "flex",
        flexDirection: "column",
        background: "var(--glass-0)",
        backdropFilter: "var(--blur)",
        WebkitBackdropFilter: "var(--blur)",
        borderLeft: "1px solid var(--glass-border)",
        height: "100%",
        overflow: "hidden",
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: "14px 16px",
          borderBottom: "1px solid var(--glass-border)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexShrink: 0,
        }}
      >
        <span
          style={{
            fontSize: 12,
            fontWeight: 600,
            color: "var(--t-hi)",
            fontFamily: "Plus Jakarta Sans",
            letterSpacing: "0.08em",
            textTransform: "uppercase",
          }}
        >
          Preview
        </span>
        <button
          onClick={() => setPreviewFile(null)}
          style={{
            background: "var(--glass-1)",
            border: "1px solid var(--glass-border)",
            borderRadius: 6,
            padding: 5,
            cursor: "pointer",
            color: "var(--t-mid)",
            display: "flex",
          }}
        >
          <Icon name="x" size={12} />
        </button>
      </div>

      {/* Content */}
      <div
        style={{
          flex: 1,
          overflow: "auto",
          padding: 16,
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <FilePreview file={previewFile} />

        {/* Metadata */}
        <div
          style={{
            background: "var(--glass-1)",
            border: "1px solid var(--glass-border)",
            borderRadius: 12,
            padding: "14px 16px",
            display: "grid",
            gap: 10,
          }}
        >
          <MetaRow label="Name" value={previewFile.name} />
          <MetaRow label="Size" value={previewFile.size} mono />
          <MetaRow label="Modified" value={previewFile.modified || "—"} mono />
          <MetaRow
            label="Extension"
            value={previewFile.ext ? previewFile.ext.toUpperCase() : "—"}
            mono
          />
          {previewFile.etag && (
            <MetaRow label="ETag" value={previewFile.etag} mono />
          )}
          <MetaRow label="Key" value={s3Key} mono />
        </div>

        {/* Actions */}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <GlassButton
            accent
            onClick={handleDownload}
            disabled={actionLoading !== null || !conn}
            style={{ width: "100%" }}
          >
            {actionLoading === "download" ? (
              <Spinner />
            ) : (
              <Icon name="download" size={14} color="#fff" />
            )}
            Download
          </GlassButton>

          <GlassButton
            onClick={handleCopyUrl}
            disabled={actionLoading !== null || !conn}
            style={{ width: "100%" }}
          >
            {actionLoading === "copyUrl" ? (
              <Spinner color="var(--t-mid)" />
            ) : (
              <Icon name="link" size={13} />
            )}
            Copy Presigned URL
          </GlassButton>

          <GlassButton
            danger
            onClick={handleDelete}
            disabled={actionLoading !== null}
            style={{ width: "100%" }}
          >
            {actionLoading === "delete" ? (
              <Spinner color="var(--red)" />
            ) : (
              <Icon name="trash" size={13} />
            )}
            Delete
          </GlassButton>
        </div>
      </div>
    </div>
  );
}

function Spinner({ color = "#fff" }: { color?: string }) {
  return (
    <div
      style={{
        width: 13,
        height: 13,
        border: "2px solid rgba(255,255,255,0.2)",
        borderTop: `2px solid ${color}`,
        borderRadius: "50%",
        animation: "spin 0.8s linear infinite",
        flexShrink: 0,
      }}
    />
  );
}

function FilePreview({ file }: { file: FileItem }) {
  const ft = getFileType(file.ext);
  const isImage = ft.key === "image";
  const isText = ["text", "code", "json"].includes(ft.key);

  return (
    <div
      style={{
        background: "var(--glass-1)",
        border: "1px solid var(--glass-border)",
        borderRadius: 14,
        aspectRatio: "4/3",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
        overflow: "hidden",
      }}
    >
      {isImage ? (
        <div
          style={{
            width: "100%",
            height: "100%",
            background: `linear-gradient(135deg, ${ft.color}22, ${ft.color}44)`,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
          }}
        >
          <span style={{ fontSize: 48, lineHeight: 1 }}>{ft.icon}</span>
          <span style={{ fontSize: 11, color: "var(--t-lo)", fontFamily: "DM Mono" }}>
            Image · Download to view
          </span>
        </div>
      ) : isText ? (
        <div
          style={{
            width: "100%",
            height: "100%",
            padding: 14,
            background: "rgba(0,0,0,0.3)",
            overflow: "hidden",
          }}
        >
          <p
            style={{
              fontSize: 10,
              fontFamily: "DM Mono",
              color: "var(--t-lo)",
              lineHeight: 1.6,
              whiteSpace: "pre-wrap",
            }}
          >
            {`# ${file.name}\n\nDownload to view content.`}
          </p>
        </div>
      ) : (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 10,
          }}
        >
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: 16,
              background: `${ft.color}18`,
              border: `1px solid ${ft.color}44`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 28,
            }}
          >
            <span style={{ color: ft.color }}>{ft.icon}</span>
          </div>
          <span style={{ fontSize: 11, color: "var(--t-lo)", fontFamily: "DM Mono" }}>
            {file.ext ? file.ext.toUpperCase() + " file" : "File"}
          </span>
        </div>
      )}
    </div>
  );
}

function MetaRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div>
      <span
        style={{
          fontSize: 10,
          color: "var(--t-lo)",
          textTransform: "uppercase",
          letterSpacing: "0.08em",
          fontFamily: "Plus Jakarta Sans",
        }}
      >
        {label}
      </span>
      <p
        style={{
          fontSize: 11,
          color: "var(--t-mid)",
          fontFamily: mono ? "DM Mono" : "Plus Jakarta Sans",
          marginTop: 2,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {value}
      </p>
    </div>
  );
}
