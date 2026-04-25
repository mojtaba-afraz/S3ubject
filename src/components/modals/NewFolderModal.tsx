import React, { useState } from "react";
import { Modal } from "../ui/Modal";
import { GlassButton } from "../ui/GlassButton";
import { GlassInput } from "../ui/GlassInput";
import { Icon } from "../ui/Icon";
import { useStore } from "@/store";

interface Props {
  onClose: () => void;
}

const INVALID_CHARS_RE = /[/\\]/;

function validateName(name: string): string | null {
  if (name.trim().length === 0) return "Name cannot be empty.";
  if (INVALID_CHARS_RE.test(name)) return "Cannot contain / or \\.";
  if (name.startsWith(".")) return "Cannot start with a dot.";
  return null;
}

export function NewFolderModal({ onClose }: Props) {
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { createFolder, selectedBucketId, path } = useStore();

  const destination = selectedBucketId
    ? [selectedBucketId, ...path].join("/")
    : "";

  const validationError = name.length > 0 ? validateName(name) : null;
  const canSubmit = name.trim().length > 0 && !validationError && !loading;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const err = validateName(name);
    if (err) { setError(err); return; }
    setError(null);
    setLoading(true);
    try {
      await createFolder(name.trim());
      onClose();
    } catch (e) {
      setError(String(e).replace(/^Error: /, ""));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal
      title="New Folder"
      subtitle={destination ? `in ${destination}` : undefined}
      onClose={onClose}
      width={420}
    >
      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <GlassInput
          label="Folder name"
          placeholder="my-folder"
          value={name}
          onChange={(e) => { setName(e.target.value); setError(null); }}
          autoFocus
        />

        {validationError && (
          <p style={{
            fontSize: 11,
            color: "var(--red)",
            fontFamily: "Plus Jakarta Sans",
            marginTop: -8,
          }}>
            {validationError}
          </p>
        )}

        {error && (
          <div style={{
            padding: "10px 14px",
            background: "rgba(220,60,60,0.08)",
            border: "1px solid rgba(220,60,60,0.25)",
            borderRadius: 10,
            fontSize: 12,
            color: "var(--red)",
            fontFamily: "Plus Jakarta Sans",
            display: "flex",
            gap: 8,
            alignItems: "flex-start",
          }}>
            <Icon name="x" size={13} color="var(--red)" style={{ marginTop: 1, flexShrink: 0 }} />
            {error}
          </div>
        )}

        <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
          <GlassButton type="button" onClick={onClose} style={{ flex: 1 }} disabled={loading}>
            Cancel
          </GlassButton>
          <GlassButton type="submit" accent style={{ flex: 2 }} disabled={!canSubmit}>
            {loading ? (
              <>
                <div style={{
                  width: 13, height: 13,
                  border: "2px solid rgba(255,255,255,0.3)",
                  borderTop: "2px solid #fff",
                  borderRadius: "50%",
                  animation: "spin 0.8s linear infinite",
                }} />
                Creating…
              </>
            ) : (
              <>
                <Icon name="folder" size={13} color="#fff" />
                Create folder
              </>
            )}
          </GlassButton>
        </div>
      </form>
    </Modal>
  );
}
