import React, { useState, useEffect, useRef, useMemo } from "react";
import { Icon } from "../ui/Icon";
import { ProviderBadge } from "../ui/ProviderBadge";
import { useStore } from "@/store";
import { MOCK_BUCKETS } from "@/lib/constants";

interface Command {
  id: string;
  label: string;
  category: string;
  icon: string;
  shortcut?: string[];
  action: () => void;
}

export function CommandPalette() {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const {
    setShowCommandPalette,
    setShowUpload,
    setShowAddConnection,
    setScreen,
    connections,
    selectBucket,
    setViewMode,
    addToast,
  } = useStore();

  const close = () => setShowCommandPalette(false);

  const commands: Command[] = useMemo(() => {
    const base: Command[] = [
      { id: "upload", label: "Upload Files", category: "Actions", icon: "upload", shortcut: ["⌘", "U"], action: () => { setShowUpload(true); close(); } },
      { id: "new-conn", label: "New Connection", category: "Actions", icon: "plus", shortcut: ["⌘", "N"], action: () => { setShowAddConnection(true); close(); } },
      { id: "grid", label: "Switch to Grid View", category: "View", icon: "grid", shortcut: ["⌘", "G"], action: () => { setViewMode("grid"); close(); } },
      { id: "list", label: "Switch to List View", category: "View", icon: "list", shortcut: ["⌘", "L"], action: () => { setViewMode("list"); close(); } },
      { id: "connections-page", label: "Go to Connections", category: "Navigate", icon: "globe", action: () => { setScreen("connections"); close(); } },
      { id: "account", label: "Go to Account", category: "Navigate", icon: "user", action: () => { setScreen("account"); close(); } },
      { id: "explorer", label: "Go to Explorer", category: "Navigate", icon: "layers", action: () => { setScreen("explorer"); close(); } },
    ];

    // Add connection shortcuts
    for (const conn of connections) {
      const buckets = MOCK_BUCKETS[conn.id] ?? [];
      for (const bucket of buckets) {
        base.push({
          id: `bucket-${bucket.id}`,
          label: bucket.name,
          category: conn.name,
          icon: "bucket",
          action: () => { selectBucket(conn.id, bucket.id); setScreen("explorer"); close(); },
        });
      }
    }

    return base;
  }, [connections]);

  const filtered = useMemo(() => {
    if (!query.trim()) return commands.slice(0, 12);
    const q = query.toLowerCase();
    return commands.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q)
    );
  }, [commands, query]);

  useEffect(() => {
    setSelected(0);
  }, [query]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelected((s) => Math.min(s + 1, filtered.length - 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelected((s) => Math.max(s - 1, 0));
      } else if (e.key === "Enter") {
        e.preventDefault();
        filtered[selected]?.action();
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [filtered, selected]);

  // Group by category
  const grouped = useMemo(() => {
    const map = new Map<string, Command[]>();
    for (const cmd of filtered) {
      const list = map.get(cmd.category) ?? [];
      list.push(cmd);
      map.set(cmd.category, list);
    }
    return map;
  }, [filtered]);

  let globalIndex = 0;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 800,
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        paddingTop: "12vh",
        background: "rgba(0,0,0,0.5)",
        backdropFilter: "blur(8px)",
        WebkitBackdropFilter: "blur(8px)",
      }}
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      <div
        className="animate-scale-in"
        style={{
          width: 560,
          maxWidth: "92vw",
          background: "rgba(12,10,24,0.92)",
          backdropFilter: "blur(48px) saturate(180%)",
          WebkitBackdropFilter: "blur(48px) saturate(180%)",
          border: "1px solid var(--glass-border)",
          borderRadius: 20,
          overflow: "hidden",
          boxShadow: "0 40px 100px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.08)",
        }}
      >
        {/* Search input */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "14px 18px",
            borderBottom: "1px solid var(--glass-border)",
          }}
        >
          <Icon name="search" size={16} color="var(--t-lo)" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search commands, connections, buckets…"
            style={{
              flex: 1,
              background: "none",
              border: "none",
              outline: "none",
              color: "var(--t-hi)",
              fontSize: 15,
              fontFamily: "Plus Jakarta Sans",
            }}
          />
          <kbd
            style={{
              fontSize: 11,
              color: "var(--t-lo)",
              background: "var(--glass-1)",
              border: "1px solid var(--glass-border)",
              borderRadius: 4,
              padding: "2px 6px",
              fontFamily: "Plus Jakarta Sans",
            }}
          >
            Esc
          </kbd>
        </div>

        {/* Results */}
        <div ref={listRef} style={{ maxHeight: 360, overflow: "auto", padding: "8px 0" }}>
          {filtered.length === 0 ? (
            <div
              style={{
                padding: "32px",
                textAlign: "center",
                color: "var(--t-lo)",
                fontSize: 13,
                fontFamily: "Plus Jakarta Sans",
              }}
            >
              No results for "{query}"
            </div>
          ) : (
            Array.from(grouped.entries()).map(([category, cmds]) => (
              <div key={category}>
                <div
                  style={{
                    padding: "6px 18px 2px",
                    fontSize: 10,
                    color: "var(--t-lo)",
                    textTransform: "uppercase",
                    letterSpacing: "0.1em",
                    fontFamily: "Plus Jakarta Sans",
                    fontWeight: 600,
                  }}
                >
                  {category}
                </div>
                {cmds.map((cmd) => {
                  const idx = globalIndex++;
                  const isSelected = idx === selected;
                  return (
                    <button
                      key={cmd.id}
                      onClick={cmd.action}
                      onMouseEnter={() => setSelected(idx)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        width: "100%",
                        padding: "9px 18px",
                        background: isSelected ? "var(--accent-faint)" : "transparent",
                        border: "none",
                        cursor: "pointer",
                        color: "var(--t-hi)",
                        fontSize: 13,
                        fontFamily: "Plus Jakarta Sans",
                        textAlign: "left",
                        transition: "background 100ms",
                      }}
                    >
                      <div
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: 7,
                          background: isSelected ? "var(--accent-dim)" : "var(--glass-2)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        <Icon
                          name={cmd.icon as Parameters<typeof Icon>[0]["name"]}
                          size={13}
                          color={isSelected ? "var(--accent)" : "var(--t-mid)"}
                        />
                      </div>
                      <span style={{ flex: 1 }}>{cmd.label}</span>
                      {cmd.shortcut && (
                        <div style={{ display: "flex", gap: 3 }}>
                          {cmd.shortcut.map((k, i) => (
                            <kbd
                              key={i}
                              style={{
                                fontSize: 10,
                                color: "var(--t-lo)",
                                background: "var(--glass-1)",
                                border: "1px solid var(--glass-border)",
                                borderRadius: 4,
                                padding: "1px 5px",
                                fontFamily: "Plus Jakarta Sans",
                              }}
                            >
                              {k}
                            </kbd>
                          ))}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: "8px 18px",
            borderTop: "1px solid var(--glass-border)",
            display: "flex",
            gap: 16,
          }}
        >
          {[
            ["↑↓", "navigate"],
            ["↵", "open"],
            ["Esc", "close"],
          ].map(([key, label]) => (
            <span key={key} style={{ fontSize: 11, color: "var(--t-lo)", fontFamily: "Plus Jakarta Sans" }}>
              <kbd
                style={{
                  background: "var(--glass-1)",
                  border: "1px solid var(--glass-border)",
                  borderRadius: 3,
                  padding: "1px 5px",
                  marginRight: 4,
                  fontFamily: "Plus Jakarta Sans",
                }}
              >
                {key}
              </kbd>
              {label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
