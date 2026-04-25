import React from "react";
import { Icon } from "../ui/Icon";
import { GlassButton } from "../ui/GlassButton";
import { useStore } from "@/store";
import { getFileType } from "@/lib/constants";
import type { FileItem } from "@/types";

export function PreviewPanel() {
  const { previewFile, setPreviewFile, addToast } = useStore();

  if (!previewFile) return null;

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

      {/* Preview area */}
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
          <MetaRow label="Modified" value={previewFile.modified || "Unknown"} mono />
          <MetaRow label="Extension" value={previewFile.ext.toUpperCase() || "—"} mono />
          <MetaRow label="ETag" value={`"${Math.random().toString(36).slice(2, 10)}..."`} mono />
        </div>

        {/* Actions */}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <GlassButton
            accent
            onClick={() => addToast(`Downloading ${previewFile.name}`)}
            style={{ width: "100%" }}
          >
            <Icon name="download" size={14} color="#fff" />
            Download
          </GlassButton>
          <GlassButton
            onClick={() => {
              navigator.clipboard.writeText(`s3://bucket/${previewFile.name}`);
              addToast("URL copied to clipboard");
            }}
            style={{ width: "100%" }}
          >
            <Icon name="link" size={13} />
            Copy URL
          </GlassButton>
          <GlassButton
            danger
            onClick={() => {
              addToast(`Deleted ${previewFile.name}`, "error");
              setPreviewFile(null);
            }}
            style={{ width: "100%" }}
          >
            <Icon name="trash" size={13} />
            Delete
          </GlassButton>
        </div>
      </div>
    </div>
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
            Image Preview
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
            {`# ${file.name}\n\nThis is a preview of the file content.\nActual content would be loaded from S3.`}
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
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
            {file.ext.toUpperCase()} file
          </span>
        </div>
      )}
    </div>
  );
}

function MetaRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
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
