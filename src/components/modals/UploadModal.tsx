import React, { useState, useEffect, useRef } from "react";
import { Modal } from "../ui/Modal";
import { Icon } from "../ui/Icon";
import { GlassButton } from "../ui/GlassButton";

interface UploadFile {
  id: string;
  name: string;
  size: string;
  progress: number;
  done: boolean;
  error?: boolean;
}

interface UploadModalProps {
  onClose: () => void;
}

export function UploadModal({ onClose }: UploadModalProps) {
  const [files, setFiles] = useState<UploadFile[]>([
    { id: "u1", name: "hero-redesign.jpg", size: "3.2 MB", progress: 100, done: true },
    { id: "u2", name: "product-video.mp4", size: "142 MB", progress: 0, done: false },
    { id: "u3", name: "assets.zip", size: "28 MB", progress: 0, done: false },
  ]);
  const [dragging, setDragging] = useState(false);
  const dropRef = useRef<HTMLDivElement>(null);

  // Simulate progress
  useEffect(() => {
    const interval = setInterval(() => {
      setFiles((prev) =>
        prev.map((f) => {
          if (f.done || f.error) return f;
          const next = Math.min(f.progress + Math.random() * 8 + 2, 100);
          return { ...f, progress: next, done: next >= 100 };
        })
      );
    }, 200);
    return () => clearInterval(interval);
  }, []);

  const totalDone = files.filter((f) => f.done).length;
  const overallProgress = files.reduce((acc, f) => acc + f.progress, 0) / files.length;

  function addFiles() {
    const newId = `u_${Date.now()}`;
    setFiles((prev) => [
      ...prev,
      { id: newId, name: "new-file.png", size: "512 KB", progress: 0, done: false },
    ]);
  }

  return (
    <Modal title="Upload Files" subtitle={`${totalDone}/${files.length} complete`} onClose={onClose} width={520}>
      {/* Drop zone */}
      <div
        ref={dropRef}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); addFiles(); }}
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
        onClick={addFiles}
      >
        <Icon name="upload" size={28} color={dragging ? "var(--accent)" : "var(--t-lo)"} style={{ margin: "0 auto 10px" }} />
        <p style={{ fontSize: 13, fontWeight: 600, color: dragging ? "var(--t-hi)" : "var(--t-mid)", fontFamily: "Plus Jakarta Sans" }}>
          Drop files here or click to browse
        </p>
        <p style={{ fontSize: 11, color: "var(--t-lo)", marginTop: 4, fontFamily: "Plus Jakarta Sans" }}>
          Supports any file type — max 5 GB per file
        </p>
      </div>

      {/* Overall progress */}
      <div style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
          <span style={{ fontSize: 12, color: "var(--t-mid)", fontFamily: "Plus Jakarta Sans" }}>
            Overall progress
          </span>
          <span style={{ fontSize: 12, fontFamily: "DM Mono", color: "var(--t-hi)" }}>
            {Math.round(overallProgress)}%
          </span>
        </div>
        <div style={{ height: 4, background: "var(--glass-2)", borderRadius: 2, overflow: "hidden" }}>
          <div
            style={{
              height: "100%",
              width: `${overallProgress}%`,
              background: "linear-gradient(90deg, var(--accent), oklch(65% 0.22 295))",
              borderRadius: 2,
              transition: "width 300ms var(--ease)",
              boxShadow: "0 0 8px var(--accent-dim)",
            }}
          />
        </div>
      </div>

      {/* File list */}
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
        {files.map((f) => (
          <FileProgressRow key={f.id} file={f} onRemove={(id) => setFiles((p) => p.filter((x) => x.id !== id))} />
        ))}
      </div>

      <div style={{ display: "flex", gap: 8 }}>
        <GlassButton onClick={onClose} style={{ flex: 1 }}>
          Cancel
        </GlassButton>
        <GlassButton accent onClick={onClose} style={{ flex: 2 }}>
          <Icon name="check" size={14} color="#fff" />
          Done
        </GlassButton>
      </div>
    </Modal>
  );
}

function FileProgressRow({
  file,
  onRemove,
}: {
  file: UploadFile;
  onRemove: (id: string) => void;
}) {
  const statusColor = file.done ? "var(--green)" : file.error ? "var(--red)" : "var(--accent)";

  return (
    <div
      style={{
        padding: "10px 14px",
        background: "var(--glass-1)",
        border: "1px solid var(--glass-border)",
        borderRadius: 10,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: file.done ? 0 : 8, alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {file.done ? (
            <div
              style={{
                width: 18,
                height: 18,
                borderRadius: "50%",
                background: "oklch(68% 0.18 155 / 0.15)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="check" size={10} color="var(--green)" />
            </div>
          ) : (
            <div
              style={{
                width: 14,
                height: 14,
                border: "2px solid var(--glass-2)",
                borderTop: `2px solid ${statusColor}`,
                borderRadius: "50%",
                animation: "spin 0.8s linear infinite",
              }}
            />
          )}
          <span style={{ fontSize: 12, color: "var(--t-hi)", fontFamily: "Plus Jakarta Sans", fontWeight: 500 }}>
            {file.name}
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 11, color: "var(--t-lo)", fontFamily: "DM Mono" }}>
            {file.size}
          </span>
          <button
            onClick={() => onRemove(file.id)}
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
        </div>
      </div>
      {!file.done && (
        <div style={{ height: 3, background: "var(--glass-2)", borderRadius: 2, overflow: "hidden" }}>
          <div
            style={{
              height: "100%",
              width: `${file.progress}%`,
              background: `linear-gradient(90deg, ${statusColor}, oklch(65% 0.22 295))`,
              borderRadius: 2,
              transition: "width 300ms var(--ease)",
            }}
          />
        </div>
      )}
    </div>
  );
}
