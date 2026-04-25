import React, { useState } from "react";
import { Icon } from "../ui/Icon";
import { ProviderBadge } from "../ui/ProviderBadge";
import { GlassButton } from "../ui/GlassButton";
import { useStore } from "@/store";
import { PROVIDERS } from "@/lib/constants";
import type { Connection } from "@/types";

export function Connections() {
  const {
    connections,
    removeConnection,
    setShowAddConnection,
    selectBucket,
    setScreen,
    addToast,
    buckets,
    bucketsLoading,
    loadBuckets,
  } = useStore();
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  function handleDelete(id: string) {
    removeConnection(id);
    addToast("Connection removed", "error");
    setConfirmDelete(null);
  }

  async function handleReconnect(conn: Connection) {
    addToast(`Reconnecting to ${conn.name}…`, "info");
    await loadBuckets(conn.id);
    const newBuckets = useStore.getState().buckets[conn.id] ?? [];
    if (newBuckets.length > 0) {
      addToast(`Reconnected — ${newBuckets.length} bucket${newBuckets.length !== 1 ? "s" : ""} found`);
    } else {
      addToast(`Connected but no buckets found`, "info");
    }
  }

  return (
    <div style={{ flex: 1, overflow: "auto", padding: 24 }} className="animate-fade-up">
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 20,
        }}
      >
        <div>
          <h2
            style={{
              fontFamily: "Syne",
              fontSize: 22,
              fontWeight: 700,
              color: "var(--t-hi)",
              letterSpacing: "-0.02em",
            }}
          >
            Storage Connections
          </h2>
          <p style={{ fontSize: 12, color: "var(--t-mid)", marginTop: 2 }}>
            {connections.length} provider{connections.length !== 1 ? "s" : ""} connected
          </p>
        </div>
        <GlassButton accent small onClick={() => setShowAddConnection(true)}>
          <Icon name="plus" size={13} color="#fff" />
          Add Connection
        </GlassButton>
      </div>

      {connections.length === 0 ? (
        <EmptyConnections onAdd={() => setShowAddConnection(true)} />
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {connections.map((conn, i) => {
            const connBuckets = buckets[conn.id] ?? [];
            const loading = bucketsLoading[conn.id] ?? false;
            return (
              <ConnectionCard
                key={conn.id}
                connection={conn}
                index={i}
                connBuckets={connBuckets}
                bucketsLoading={loading}
                onBrowse={() => {
                  if (connBuckets.length > 0) {
                    selectBucket(conn.id, connBuckets[0].id);
                    setScreen("explorer");
                  } else {
                    addToast("No buckets loaded yet — try reconnecting", "info");
                  }
                }}
                onDelete={() => setConfirmDelete(conn.id)}
                onReconnect={() => handleReconnect(conn)}
              />
            );
          })}
        </div>
      )}

      {/* Delete confirmation */}
      {confirmDelete && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 800,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "rgba(0,0,0,0.6)",
            backdropFilter: "blur(8px)",
            WebkitBackdropFilter: "blur(8px)",
          }}
          onClick={() => setConfirmDelete(null)}
        >
          <div
            className="animate-scale-in"
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "rgba(12,10,24,0.92)",
              backdropFilter: "blur(40px)",
              WebkitBackdropFilter: "blur(40px)",
              border: "1px solid var(--glass-border)",
              borderRadius: 20,
              padding: "28px 32px",
              maxWidth: 380,
              textAlign: "center",
              boxShadow: "0 40px 80px rgba(0,0,0,0.5)",
            }}
          >
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: 14,
                background: "rgba(220,60,60,0.12)",
                border: "1px solid rgba(220,60,60,0.3)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                margin: "0 auto 16px",
              }}
            >
              <Icon name="trash" size={22} color="var(--red)" />
            </div>
            <p style={{ fontSize: 16, fontWeight: 700, color: "var(--t-hi)", marginBottom: 8 }}>
              Remove connection?
            </p>
            <p style={{ fontSize: 13, color: "var(--t-mid)", marginBottom: 24 }}>
              This will remove the connection from S3ubject. Your data won't be deleted.
            </p>
            <div style={{ display: "flex", gap: 10 }}>
              <GlassButton onClick={() => setConfirmDelete(null)} style={{ flex: 1 }}>
                Cancel
              </GlassButton>
              <GlassButton danger onClick={() => handleDelete(confirmDelete)} style={{ flex: 1 }}>
                Remove
              </GlassButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ConnectionCard({
  connection,
  index,
  connBuckets,
  bucketsLoading,
  onBrowse,
  onDelete,
  onReconnect,
}: {
  connection: Connection;
  index: number;
  connBuckets: ReturnType<typeof useStore.getState>["buckets"][string];
  bucketsLoading: boolean;
  onBrowse: () => void;
  onDelete: () => void;
  onReconnect: () => void;
}) {
  const [hov, setHov] = useState(false);
  const p = PROVIDERS[connection.provider];

  return (
    <div
      className="animate-fade-up"
      style={{
        background: hov ? "var(--glass-2)" : "var(--glass-1)",
        border: "1px solid var(--glass-border)",
        borderRadius: 16,
        padding: "20px 24px",
        transition: "all 180ms var(--ease)",
        animationDelay: `${index * 50}ms`,
      }}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
    >
      <div style={{ display: "flex", alignItems: "flex-start", gap: 16 }}>
        <ProviderBadge provider={connection.provider} size={44} />

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
            <h3
              style={{
                fontSize: 15,
                fontWeight: 700,
                color: "var(--t-hi)",
                fontFamily: "Plus Jakarta Sans",
              }}
            >
              {connection.name}
            </h3>
            <StatusBadge status={connection.status} />
          </div>

          <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
            <Meta label="Provider" value={p.name} />
            <Meta label="Region" value={connection.region} mono />
            {connection.endpoint && (
              <Meta label="Endpoint" value={connection.endpoint} mono />
            )}
            <Meta
              label="Buckets"
              value={
                bucketsLoading
                  ? "Loading…"
                  : connBuckets
                  ? String(connBuckets.length)
                  : "—"
              }
            />
          </div>

          {/* Bucket chips */}
          {bucketsLoading ? (
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 10 }}>
              <div
                style={{
                  width: 10,
                  height: 10,
                  border: "2px solid var(--glass-2)",
                  borderTop: "2px solid var(--accent)",
                  borderRadius: "50%",
                  animation: "spin 0.8s linear infinite",
                }}
              />
              <span style={{ fontSize: 11, color: "var(--t-lo)", fontFamily: "Plus Jakarta Sans" }}>
                Loading buckets…
              </span>
            </div>
          ) : connBuckets && connBuckets.length > 0 ? (
            <div style={{ display: "flex", gap: 6, marginTop: 12, flexWrap: "wrap" }}>
              {connBuckets.map((b) => (
                <span
                  key={b.id}
                  style={{
                    fontSize: 11,
                    fontFamily: "DM Mono",
                    padding: "3px 10px",
                    background: "var(--glass-1)",
                    border: "1px solid var(--glass-border)",
                    borderRadius: 20,
                    color: "var(--t-mid)",
                  }}
                >
                  {b.name}
                </span>
              ))}
            </div>
          ) : null}
        </div>

        {/* Actions */}
        <div
          style={{
            display: "flex",
            gap: 8,
            flexShrink: 0,
            opacity: hov ? 1 : 0.5,
            transition: "opacity 150ms",
          }}
        >
          <GlassButton accent small onClick={onBrowse}>
            <Icon name="folder" size={12} color="#fff" />
            Browse
          </GlassButton>
          <GlassButton small onClick={onReconnect} disabled={bucketsLoading}>
            <Icon name="refresh" size={12} />
            Reconnect
          </GlassButton>
          <GlassButton danger small onClick={onDelete}>
            <Icon name="trash" size={12} />
          </GlassButton>
        </div>
      </div>
    </div>
  );
}

function Meta({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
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
          fontSize: 12,
          color: "var(--t-mid)",
          fontFamily: mono ? "DM Mono" : "Plus Jakarta Sans",
          marginTop: 1,
        }}
      >
        {value}
      </p>
    </div>
  );
}

function StatusBadge({ status }: { status: Connection["status"] }) {
  const map = {
    connected: { color: "var(--green)", label: "Connected" },
    idle: { color: "var(--t-lo)", label: "Idle" },
    error: { color: "var(--red)", label: "Error" },
    connecting: { color: "var(--amber)", label: "Connecting" },
  };
  const { color, label } = map[status];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        fontSize: 11,
        fontFamily: "Plus Jakarta Sans",
        fontWeight: 600,
        padding: "2px 8px",
        background: `${color}18`,
        border: `1px solid ${color}44`,
        borderRadius: 20,
        color,
      }}
    >
      <span
        style={{
          width: 5,
          height: 5,
          borderRadius: "50%",
          background: color,
          display: "inline-block",
        }}
      />
      {label}
    </span>
  );
}

function EmptyConnections({ onAdd }: { onAdd: () => void }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: 60,
        textAlign: "center",
        gap: 16,
      }}
    >
      <div
        style={{
          width: 72,
          height: 72,
          borderRadius: 20,
          background: "var(--glass-1)",
          border: "1px solid var(--glass-border)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name="cloud" size={32} color="var(--t-lo)" />
      </div>
      <div>
        <p
          style={{
            fontSize: 16,
            fontWeight: 600,
            color: "var(--t-hi)",
            marginBottom: 6,
            fontFamily: "Plus Jakarta Sans",
          }}
        >
          No connections yet
        </p>
        <p style={{ fontSize: 13, color: "var(--t-mid)", fontFamily: "Plus Jakarta Sans" }}>
          Add your first S3-compatible storage to get started.
        </p>
      </div>
      <GlassButton accent onClick={onAdd} style={{ gap: 8 }}>
        <Icon name="plus" size={14} color="#fff" />
        Add Connection
      </GlassButton>
    </div>
  );
}
