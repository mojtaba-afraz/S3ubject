import React from "react";
import { useStore } from "@/store";
import { ACCENT_COLORS } from "@/lib/constants";
import type { AccentColor } from "@/types";

const ACCENT_OPTIONS: { id: AccentColor; label: string }[] = [
  { id: "cobalt", label: "Cobalt" },
  { id: "violet", label: "Violet" },
  { id: "emerald", label: "Emerald" },
  { id: "rose", label: "Rose" },
];

export function TweaksPanel() {
  const { accentColor, setAccentColor, setShowTweaks } = useStore();

  return (
    <div
      className="animate-slide-left"
      style={{
        position: "fixed",
        top: 60,
        right: 16,
        zIndex: 500,
        width: 260,
        background: "rgba(12,10,24,0.9)",
        backdropFilter: "blur(40px) saturate(180%)",
        WebkitBackdropFilter: "blur(40px) saturate(180%)",
        border: "1px solid var(--glass-border)",
        borderRadius: 16,
        padding: "16px 18px",
        boxShadow: "0 24px 60px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.06)",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 16,
        }}
      >
        <span
          style={{
            fontSize: 11,
            fontWeight: 600,
            color: "var(--t-mid)",
            textTransform: "uppercase",
            letterSpacing: "0.08em",
            fontFamily: "Plus Jakarta Sans",
          }}
        >
          Tweaks
        </span>
        <button
          onClick={() => setShowTweaks(false)}
          style={{
            background: "none",
            border: "none",
            cursor: "pointer",
            color: "var(--t-lo)",
            fontSize: 16,
            padding: 2,
          }}
        >
          ×
        </button>
      </div>

      {/* Accent color */}
      <div style={{ marginBottom: 16 }}>
        <p
          style={{
            fontSize: 11,
            color: "var(--t-lo)",
            marginBottom: 10,
            fontFamily: "Plus Jakarta Sans",
            textTransform: "uppercase",
            letterSpacing: "0.08em",
          }}
        >
          Accent Color
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {ACCENT_OPTIONS.map((opt) => {
            const color = ACCENT_COLORS[opt.id];
            const active = accentColor === opt.id;
            return (
              <button
                key={opt.id}
                onClick={() => {
                  setAccentColor(opt.id);
                  document.documentElement.style.setProperty("--accent", color);
                  document.documentElement.style.setProperty("--accent-dim", `${color.replace(")", " / 0.35)")}`);
                  document.documentElement.style.setProperty("--accent-faint", `${color.replace(")", " / 0.12)")}`);
                  document.documentElement.style.setProperty("--accent-border", `${color.replace(")", " / 0.4)")}`);
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "8px 12px",
                  background: active ? "var(--glass-3)" : "var(--glass-1)",
                  border: `1px solid ${active ? "var(--glass-border-hi)" : "var(--glass-border)"}`,
                  borderRadius: 8,
                  cursor: "pointer",
                  transition: "all 150ms",
                }}
              >
                <div
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: "50%",
                    background: color,
                    boxShadow: active ? `0 0 8px ${color}` : undefined,
                    flexShrink: 0,
                  }}
                />
                <span
                  style={{
                    fontSize: 12,
                    color: active ? "var(--t-hi)" : "var(--t-mid)",
                    fontFamily: "Plus Jakarta Sans",
                    fontWeight: active ? 600 : 400,
                  }}
                >
                  {opt.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <p style={{ fontSize: 11, color: "var(--t-faint)", fontFamily: "Plus Jakarta Sans", textAlign: "center" }}>
        More customizations coming soon
      </p>
    </div>
  );
}
