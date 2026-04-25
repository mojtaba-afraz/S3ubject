import React from "react";
import { useStore } from "@/store";
import { KEYBOARD_SHORTCUTS } from "@/lib/constants";

export function ShortcutsOverlay() {
  const setShowShortcuts = useStore((s) => s.setShowShortcuts);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 800,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(0,0,0,0.55)",
        backdropFilter: "blur(8px)",
        WebkitBackdropFilter: "blur(8px)",
      }}
      onClick={() => setShowShortcuts(false)}
    >
      <div
        className="animate-scale-in"
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "rgba(12,10,24,0.92)",
          backdropFilter: "blur(48px)",
          WebkitBackdropFilter: "blur(48px)",
          border: "1px solid var(--glass-border)",
          borderRadius: 20,
          padding: "28px",
          width: 440,
          maxWidth: "90vw",
          boxShadow: "0 40px 80px rgba(0,0,0,0.5)",
        }}
      >
        <h3
          style={{
            fontFamily: "Syne",
            fontSize: 18,
            fontWeight: 700,
            color: "var(--t-hi)",
            marginBottom: 20,
            letterSpacing: "-0.01em",
          }}
        >
          Keyboard Shortcuts
        </h3>

        <div style={{ display: "grid", gap: 6 }}>
          {KEYBOARD_SHORTCUTS.map((s, i) => (
            <div
              key={i}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "8px 0",
                borderBottom: i < KEYBOARD_SHORTCUTS.length - 1 ? "1px solid var(--glass-border)" : "none",
              }}
            >
              <span style={{ fontSize: 13, color: "var(--t-mid)", fontFamily: "Plus Jakarta Sans" }}>
                {s.label}
              </span>
              <div style={{ display: "flex", gap: 4 }}>
                {s.keys.map((key, ki) => (
                  <kbd
                    key={ki}
                    style={{
                      fontSize: 11,
                      color: "var(--t-hi)",
                      background: "var(--glass-2)",
                      border: "1px solid var(--glass-border)",
                      borderRadius: 5,
                      padding: "2px 7px",
                      fontFamily: "Plus Jakarta Sans",
                      fontWeight: 500,
                    }}
                  >
                    {key}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>

        <button
          onClick={() => setShowShortcuts(false)}
          style={{
            marginTop: 20,
            width: "100%",
            padding: "10px",
            background: "var(--glass-1)",
            border: "1px solid var(--glass-border)",
            borderRadius: 10,
            cursor: "pointer",
            color: "var(--t-mid)",
            fontSize: 13,
            fontFamily: "Plus Jakarta Sans",
          }}
        >
          Close
        </button>
      </div>
    </div>
  );
}
