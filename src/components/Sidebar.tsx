import React, { useState } from "react";
import { Icon } from "./ui/Icon";
import { ProviderBadge } from "./ui/ProviderBadge";
import { useStore } from "@/store";
import type { Screen } from "@/types";

const NAV_ITEMS: { id: Screen; icon: string; label: string }[] = [
  { id: "explorer", icon: "layers", label: "Explorer" },
  { id: "connections", icon: "globe", label: "Connections" },
  { id: "account", icon: "user", label: "Account" },
];

export function Sidebar() {
  const {
    screen,
    setScreen,
    connections,
    expandedConnections,
    toggleConnectionExpanded,
    buckets,
    bucketsLoading,
    selectedBucketId,
    selectBucket,
    setShowAddConnection,
    user,
  } = useStore();

  return (
    <div
      data-tour="sidebar"
      style={{
        width: 240,
        flexShrink: 0,
        display: "flex",
        flexDirection: "column",
        background: "var(--glass-0)",
        backdropFilter: "var(--blur)",
        WebkitBackdropFilter: "var(--blur)",
        borderRight: "1px solid var(--glass-border)",
        height: "100%",
        overflow: "hidden",
      }}
    >
      {/* Titlebar spacer */}
      <div className="drag-region" style={{ height: 52, flexShrink: 0 }} />

      {/* Logo */}
      <div
        style={{
          padding: "0 16px 16px",
          display: "flex",
          alignItems: "center",
          gap: 10,
          borderBottom: "1px solid var(--glass-border)",
          marginBottom: 8,
        }}
      >
        <div
          style={{
            width: 30,
            height: 30,
            borderRadius: 9,
            background: "linear-gradient(135deg, var(--accent), oklch(65% 0.22 295))",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            boxShadow: "0 0 16px var(--accent-dim)",
          }}
        >
          <span
            style={{
              fontSize: 12,
              fontWeight: 800,
              color: "#fff",
              fontFamily: "Syne",
              letterSpacing: "-0.03em",
            }}
          >
            S3
          </span>
        </div>
        <span
          style={{
            fontFamily: "Syne",
            fontWeight: 700,
            fontSize: 16,
            color: "var(--t-hi)",
            letterSpacing: "-0.02em",
          }}
        >
          S3ubject
        </span>
      </div>

      {/* Nav items */}
      <nav style={{ padding: "4px 8px", marginBottom: 4 }}>
        {NAV_ITEMS.map((item) => (
          <NavItem
            key={item.id}
            item={item}
            active={screen === item.id}
            onClick={() => setScreen(item.id)}
          />
        ))}
      </nav>

      {/* Divider */}
      <div style={{ height: 1, background: "var(--glass-border)", margin: "4px 16px 8px" }} />

      {/* Connections tree */}
      <div style={{ flex: 1, overflow: "auto", padding: "0 8px" }}>
        <p
          style={{
            fontSize: 10,
            fontWeight: 600,
            color: "var(--t-lo)",
            textTransform: "uppercase",
            letterSpacing: "0.1em",
            padding: "4px 8px",
            marginBottom: 4,
          }}
        >
          Connections
        </p>

        {connections.length === 0 && (
          <p
            style={{
              fontSize: 11,
              color: "var(--t-faint)",
              padding: "4px 8px",
              fontFamily: "Plus Jakarta Sans",
            }}
          >
            No connections yet
          </p>
        )}

        {connections.map((conn) => {
          const expanded = expandedConnections.has(conn.id);
          const connBuckets = buckets[conn.id] ?? [];
          const loading = bucketsLoading[conn.id] ?? false;

          return (
            <div key={conn.id} className="animate-fade-up">
              <button
                onClick={() => toggleConnectionExpanded(conn.id)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  width: "100%",
                  padding: "7px 8px",
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  borderRadius: 8,
                  color: "var(--t-mid)",
                  fontSize: 12,
                  fontFamily: "Plus Jakarta Sans",
                  fontWeight: 600,
                  transition: "all 120ms",
                  textAlign: "left",
                }}
                onMouseEnter={(e) =>
                  ((e.currentTarget as HTMLElement).style.background = "var(--glass-1)")
                }
                onMouseLeave={(e) =>
                  ((e.currentTarget as HTMLElement).style.background = "transparent")
                }
              >
                <ProviderBadge provider={conn.provider} size={18} />
                <span
                  style={{
                    flex: 1,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {conn.name}
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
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
                      flexShrink: 0,
                    }}
                  />
                  <Icon
                    name="chevronR"
                    size={12}
                    color="var(--t-lo)"
                    style={{
                      transform: expanded ? "rotate(90deg)" : "none",
                      transition: "transform 200ms",
                    }}
                  />
                </div>
              </button>

              {expanded && (
                <div style={{ paddingLeft: 14, marginBottom: 4 }}>
                  {loading ? (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "6px 8px",
                        color: "var(--t-lo)",
                        fontSize: 11,
                        fontFamily: "Plus Jakarta Sans",
                      }}
                    >
                      <div
                        style={{
                          width: 10,
                          height: 10,
                          border: "2px solid var(--glass-2)",
                          borderTop: "2px solid var(--accent)",
                          borderRadius: "50%",
                          animation: "spin 0.8s linear infinite",
                          flexShrink: 0,
                        }}
                      />
                      Loading buckets…
                    </div>
                  ) : connBuckets.length === 0 ? (
                    <p
                      style={{
                        fontSize: 11,
                        color: "var(--t-faint)",
                        padding: "4px 8px",
                        fontFamily: "Plus Jakarta Sans",
                      }}
                    >
                      {conn.status === "error" ? "Connection failed" : "No buckets"}
                    </p>
                  ) : (
                    connBuckets.map((bucket) => {
                      const active = selectedBucketId === bucket.id;
                      return (
                        <button
                          key={bucket.id}
                          onClick={() => {
                            selectBucket(conn.id, bucket.id);
                            setScreen("explorer");
                          }}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            width: "100%",
                            padding: "6px 8px",
                            background: active
                              ? "var(--accent-faint)"
                              : "transparent",
                            border: active
                              ? "1px solid var(--accent-border)"
                              : "1px solid transparent",
                            borderRadius: 8,
                            cursor: "pointer",
                            color: active ? "var(--t-hi)" : "var(--t-mid)",
                            fontSize: 12,
                            fontFamily: "Plus Jakarta Sans",
                            transition: "all 120ms",
                            textAlign: "left",
                            marginBottom: 2,
                          }}
                          onMouseEnter={(e) => {
                            if (!active)
                              (e.currentTarget as HTMLElement).style.background =
                                "var(--glass-1)";
                          }}
                          onMouseLeave={(e) => {
                            if (!active)
                              (e.currentTarget as HTMLElement).style.background =
                                "transparent";
                          }}
                        >
                          <Icon
                            name="bucket"
                            size={12}
                            color={active ? "var(--accent)" : "var(--t-lo)"}
                          />
                          <span
                            style={{
                              flex: 1,
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {bucket.name}
                          </span>
                          {active && (
                            <Icon name="chevronR" size={10} color="var(--accent)" />
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Footer */}
      <div style={{ borderTop: "1px solid var(--glass-border)", padding: "12px 8px" }}>
        <button
          data-tour="add-connection"
          onClick={() => setShowAddConnection(true)}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            width: "100%",
            padding: "8px 10px",
            background: "var(--glass-1)",
            border: "1px solid var(--glass-border)",
            borderRadius: 8,
            cursor: "pointer",
            color: "var(--t-mid)",
            fontSize: 12,
            fontFamily: "Plus Jakarta Sans",
            fontWeight: 600,
            transition: "all 150ms",
            marginBottom: 8,
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLElement).style.background = "var(--glass-2)";
            (e.currentTarget as HTMLElement).style.color = "var(--t-hi)";
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLElement).style.background = "var(--glass-1)";
            (e.currentTarget as HTMLElement).style.color = "var(--t-mid)";
          }}
        >
          <Icon name="plus" size={13} />
          New Connection
        </button>

        {/* User chip */}
        <button
          onClick={() => setScreen("account")}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            width: "100%",
            padding: "8px 10px",
            background: "transparent",
            border: "none",
            borderRadius: 8,
            cursor: "pointer",
            transition: "background 120ms",
          }}
          onMouseEnter={(e) =>
            ((e.currentTarget as HTMLElement).style.background = "var(--glass-1)")
          }
          onMouseLeave={(e) =>
            ((e.currentTarget as HTMLElement).style.background = "transparent")
          }
        >
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: "50%",
              background:
                "linear-gradient(135deg, var(--accent), oklch(65% 0.22 295))",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              fontSize: 11,
              fontWeight: 700,
              color: "#fff",
              fontFamily: "Plus Jakarta Sans",
            }}
          >
            {user.avatar}
          </div>
          <div style={{ textAlign: "left", overflow: "hidden" }}>
            <p
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: "var(--t-hi)",
                fontFamily: "Plus Jakarta Sans",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {user.name}
            </p>
            <p style={{ fontSize: 10, color: "var(--t-mid)", fontFamily: "Plus Jakarta Sans" }}>
              {user.plan} Plan
            </p>
          </div>
        </button>
      </div>
    </div>
  );
}

function NavItem({
  item,
  active,
  onClick,
}: {
  item: { id: Screen; icon: string; label: string };
  active: boolean;
  onClick: () => void;
}) {
  const [hov, setHov] = useState(false);
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        width: "100%",
        padding: "8px 10px",
        background: active ? "var(--accent-faint)" : hov ? "var(--glass-1)" : "transparent",
        border: active ? "1px solid var(--accent-border)" : "1px solid transparent",
        borderRadius: 8,
        cursor: "pointer",
        color: active ? "var(--t-hi)" : "var(--t-mid)",
        fontSize: 13,
        fontFamily: "Plus Jakarta Sans",
        fontWeight: active ? 600 : 500,
        transition: "all 150ms var(--ease)",
        textAlign: "left",
        marginBottom: 2,
      }}
    >
      <Icon
        name={item.icon as Parameters<typeof Icon>[0]["name"]}
        size={15}
        color={active ? "var(--accent)" : "var(--t-mid)"}
      />
      {item.label}
    </button>
  );
}
