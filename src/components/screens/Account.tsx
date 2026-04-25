import React, { useState } from "react";
import { Icon } from "../ui/Icon";
import { GlassButton } from "../ui/GlassButton";
import { GlassInput } from "../ui/GlassInput";
import { useStore } from "@/store";
import type { User } from "@/types";
import { PROVIDERS } from "@/lib/constants";

type AccountTab = "profile" | "storage" | "security" | "api";

export function Account() {
  const [tab, setTab] = useState<AccountTab>("profile");
  const { user, updateUser, addToast, startTour } = useStore();

  const tabs: { id: AccountTab; label: string; icon: string }[] = [
    { id: "profile", label: "Profile", icon: "user" },
    { id: "storage", label: "Storage", icon: "bucket" },
    { id: "security", label: "Security", icon: "shield" },
    { id: "api", label: "API", icon: "key" },
  ];

  return (
    <div style={{ flex: 1, overflow: "auto", padding: 24 }} className="animate-fade-up">
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 20,
          marginBottom: 28,
          padding: "20px 24px",
          background: "var(--glass-1)",
          border: "1px solid var(--glass-border)",
          borderRadius: 20,
        }}
      >
        <div
          style={{
            width: 64,
            height: 64,
            borderRadius: "50%",
            background: "linear-gradient(135deg, var(--accent), oklch(65% 0.22 295))",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 24,
            fontWeight: 700,
            color: "#fff",
            fontFamily: "Syne",
            flexShrink: 0,
            boxShadow: "0 0 24px var(--accent-dim)",
          }}
        >
          {user.avatar}
        </div>
        <div style={{ flex: 1 }}>
          <h2
            style={{
              fontFamily: "Syne",
              fontSize: 20,
              fontWeight: 700,
              color: "var(--t-hi)",
              letterSpacing: "-0.02em",
            }}
          >
            {user.name}
          </h2>
          <p style={{ fontSize: 13, color: "var(--t-mid)", fontFamily: "Plus Jakarta Sans" }}>
            {user.email}
          </p>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                color: "var(--accent)",
                background: "var(--accent-faint)",
                border: "1px solid var(--accent-border)",
                borderRadius: 20,
                padding: "2px 10px",
                fontFamily: "Plus Jakarta Sans",
              }}
            >
              {user.plan} Plan
            </span>
            <span style={{ fontSize: 11, color: "var(--t-lo)", fontFamily: "Plus Jakarta Sans" }}>
              Member since {user.joined}
            </span>
          </div>
        </div>
        <GlassButton small onClick={() => startTour()}>
          <Icon name="sparkles" size={12} />
          Restart Tour
        </GlassButton>
      </div>

      {/* Tabs */}
      <div
        style={{
          display: "flex",
          gap: 4,
          marginBottom: 20,
          background: "var(--glass-1)",
          border: "1px solid var(--glass-border)",
          borderRadius: 12,
          padding: 4,
          width: "fit-content",
        }}
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 7,
              padding: "7px 16px",
              background: tab === t.id ? "var(--glass-3)" : "transparent",
              border: "none",
              borderRadius: 8,
              cursor: "pointer",
              color: tab === t.id ? "var(--t-hi)" : "var(--t-mid)",
              fontSize: 13,
              fontWeight: tab === t.id ? 600 : 400,
              fontFamily: "Plus Jakarta Sans",
              transition: "all 150ms",
            }}
          >
            <Icon
              name={t.icon as Parameters<typeof Icon>[0]["name"]}
              size={13}
              color={tab === t.id ? "var(--accent)" : "var(--t-lo)"}
            />
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {tab === "profile" && <ProfileTab user={user} onSave={(patch) => { updateUser(patch); addToast("Profile saved"); }} />}
      {tab === "storage" && <StorageTab />}
      {tab === "security" && <SecurityTab />}
      {tab === "api" && <ApiTab user={user} onCopy={() => addToast("API key copied")} onRegenerate={() => addToast("API key regenerated", "info")} />}
    </div>
  );
}

/* ─── Profile Tab ────────────────────────────────────────────────── */

function ProfileTab({
  user,
  onSave,
}: {
  user: User;
  onSave: (patch: Partial<User>) => void;
}) {
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [password, setPassword] = useState("");

  return (
    <Section title="Profile Information">
      <div style={{ maxWidth: 480 }}>
        <GlassInput label="Display Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
        <GlassInput label="Email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" type="email" />
        <GlassInput label="New Password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Leave blank to keep current" type="password" />
        <GlassButton accent onClick={() => onSave({ name, email })} style={{ marginTop: 8 }}>
          <Icon name="check" size={14} color="#fff" />
          Save Changes
        </GlassButton>
      </div>
    </Section>
  );
}

/* ─── Storage Tab ────────────────────────────────────────────────── */

function StorageTab() {
  const { connections, buckets } = useStore();

  return (
    <>
      <Section title="Connections Overview">
        {connections.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--t-mid)", fontFamily: "Plus Jakarta Sans" }}>
            No connections added yet. Add a connection to see storage info here.
          </p>
        ) : (
          <div style={{ display: "grid", gap: 8 }}>
            {connections.map((conn) => {
              const connBuckets = buckets[conn.id] ?? [];
              const providerColor = PROVIDERS[conn.provider]?.color ?? "#888";
              return (
                <div
                  key={conn.id}
                  style={{
                    padding: "14px 18px",
                    background: "var(--glass-1)",
                    border: "1px solid var(--glass-border)",
                    borderRadius: 12,
                    display: "flex",
                    alignItems: "center",
                    gap: 16,
                  }}
                >
                  <div
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: "50%",
                      background:
                        conn.status === "connected"
                          ? "var(--green)"
                          : conn.status === "error"
                          ? "var(--red)"
                          : "var(--t-lo)",
                      flexShrink: 0,
                    }}
                  />
                  <div style={{ flex: 1 }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        marginBottom: 6,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 13,
                          color: "var(--t-hi)",
                          fontFamily: "Plus Jakarta Sans",
                          fontWeight: 500,
                        }}
                      >
                        {conn.name}
                      </span>
                      <span
                        style={{
                          fontSize: 12,
                          color: "var(--t-mid)",
                          fontFamily: "DM Mono",
                        }}
                      >
                        {connBuckets.length} bucket{connBuckets.length !== 1 ? "s" : ""}
                      </span>
                    </div>
                    <div
                      style={{
                        height: 3,
                        background: "var(--glass-2)",
                        borderRadius: 2,
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          height: "100%",
                          width: conn.status === "connected" ? "100%" : "0%",
                          background: providerColor,
                          borderRadius: 2,
                          transition: "width 600ms var(--ease)",
                        }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Section>
    </>
  );
}

/* ─── Security Tab ───────────────────────────────────────────────── */

function SecurityTab() {
  const sessions = [
    { device: 'MacBook Pro 16" M3', location: "San Francisco, CA", current: true, time: "Now" },
    { device: "iPhone 16 Pro", location: "San Francisco, CA", current: false, time: "2h ago" },
    { device: "VS Code Remote", location: "us-east-1", current: false, time: "3d ago" },
  ];

  return (
    <Section title="Active Sessions">
      <div style={{ display: "grid", gap: 8 }}>
        {sessions.map((s, i) => (
          <div
            key={i}
            style={{
              padding: "14px 18px",
              background: "var(--glass-1)",
              border: `1px solid ${s.current ? "var(--glass-border-hi)" : "var(--glass-border)"}`,
              borderRadius: 12,
              display: "flex",
              alignItems: "center",
              gap: 16,
            }}
          >
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: "var(--glass-2)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="shield" size={16} color="var(--t-mid)" />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: "var(--t-hi)", fontFamily: "Plus Jakarta Sans" }}>
                  {s.device}
                </span>
                {s.current && (
                  <span
                    style={{
                      fontSize: 10,
                      color: "var(--green)",
                      background: "oklch(68% 0.18 155 / 0.12)",
                      border: "1px solid oklch(68% 0.18 155 / 0.3)",
                      borderRadius: 20,
                      padding: "1px 8px",
                      fontFamily: "Plus Jakarta Sans",
                    }}
                  >
                    Current
                  </span>
                )}
              </div>
              <p style={{ fontSize: 11, color: "var(--t-lo)", fontFamily: "DM Mono" }}>
                {s.location} · {s.time}
              </p>
            </div>
            {!s.current && (
              <GlassButton danger small>
                Revoke
              </GlassButton>
            )}
          </div>
        ))}
      </div>
    </Section>
  );
}

/* ─── API Tab ────────────────────────────────────────────────────── */

function ApiTab({
  user,
  onCopy,
  onRegenerate,
}: {
  user: User;
  onCopy: () => void;
  onRegenerate: () => void;
}) {
  return (
    <Section title="API Access">
      <div style={{ maxWidth: 520 }}>
        <p style={{ fontSize: 13, color: "var(--t-mid)", marginBottom: 16, fontFamily: "Plus Jakarta Sans" }}>
          Use this key to access S3ubject programmatically. Keep it secret — it has full access to your account.
        </p>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "12px 16px",
            background: "var(--glass-1)",
            border: "1px solid var(--glass-border)",
            borderRadius: 12,
            marginBottom: 12,
          }}
        >
          <Icon name="key" size={16} color="var(--t-lo)" />
          <span
            style={{
              flex: 1,
              fontFamily: "DM Mono",
              fontSize: 13,
              color: "var(--t-mid)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {user.apiKey}
          </span>
          <GlassButton small onClick={onCopy}>
            <Icon name="copy" size={11} />
            Copy
          </GlassButton>
          <GlassButton small onClick={onRegenerate}>
            <Icon name="refresh" size={11} />
            Regenerate
          </GlassButton>
        </div>

        <div
          style={{
            padding: "12px 16px",
            background: "rgba(255,160,0,0.05)",
            border: "1px solid rgba(255,160,0,0.2)",
            borderRadius: 10,
            display: "flex",
            gap: 10,
          }}
        >
          <Icon name="info" size={14} color="var(--amber)" style={{ flexShrink: 0, marginTop: 1 }} />
          <p style={{ fontSize: 12, color: "var(--t-mid)", lineHeight: 1.6, fontFamily: "Plus Jakarta Sans" }}>
            Regenerating your API key will immediately invalidate the current key. Any apps using the old key will need to be updated.
          </p>
        </div>
      </div>
    </Section>
  );
}

/* ─── Section wrapper ────────────────────────────────────────────── */

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 28 }}>
      <h3
        style={{
          fontSize: 14,
          fontWeight: 600,
          color: "var(--t-hi)",
          fontFamily: "Plus Jakarta Sans",
          marginBottom: 14,
          paddingBottom: 10,
          borderBottom: "1px solid var(--glass-border)",
        }}
      >
        {title}
      </h3>
      {children}
    </div>
  );
}
