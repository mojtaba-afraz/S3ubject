import React, { useState } from "react";
import { Modal } from "../ui/Modal";
import { GlassButton } from "../ui/GlassButton";
import { GlassInput } from "../ui/GlassInput";
import { Icon } from "../ui/Icon";
import { useStore } from "@/store";

interface Props {
  onClose: () => void;
}

const BUCKET_RE = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;

function validateName(name: string): string | null {
  if (name.length < 3) return "Minimum 3 characters.";
  if (name.length > 63) return "Maximum 63 characters.";
  if (!BUCKET_RE.test(name)) return "Lowercase letters, numbers, hyphens and dots only.";
  if (name.includes("..")) return "Cannot contain consecutive dots.";
  if (name.startsWith("-") || name.endsWith("-")) return "Cannot start or end with a hyphen.";
  return null;
}

export function CreateBucketModal({ onClose }: Props) {
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { createBucket, setShowCreateBucket, selectedConnectionId, connections } = useStore();
  const conn = connections.find((c) => c.id === selectedConnectionId);

  const validationError = name.length > 0 ? validateName(name) : null;
  const canSubmit = name.length >= 3 && !validationError && !loading;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const err = validateName(name);
    if (err) { setError(err); return; }
    setError(null);
    setLoading(true);
    try {
      await createBucket(name.trim());
      setShowCreateBucket(false);
      onClose();
    } catch (e) {
      setError(String(e).replace(/^Error: /, ""));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal
      title="Create Bucket"
      subtitle={conn ? `on ${conn.name}` : undefined}
      onClose={onClose}
      width={460}
    >
      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <GlassInput
          label="Bucket name"
          placeholder="my-bucket-name"
          value={name}
          onChange={(e) => { setName(e.target.value.toLowerCase()); setError(null); }}
          mono
          autoFocus
        />

        <p style={{
          fontSize: 11,
          color: validationError ? "var(--red)" : "var(--t-lo)",
          fontFamily: "Plus Jakarta Sans",
          marginTop: -8,
        }}>
          {validationError ?? "3–63 chars · lowercase · letters, numbers, hyphens, dots"}
        </p>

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
                <Icon name="bucket" size={13} color="#fff" />
                Create bucket
              </>
            )}
          </GlassButton>
        </div>
      </form>
    </Modal>
  );
}
