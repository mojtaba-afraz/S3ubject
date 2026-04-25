import React, { useEffect } from "react";
import { Icon } from "./Icon";
import { useStore } from "@/store";
import type { Toast as ToastType } from "@/types";

function ToastItem({ toast }: { toast: ToastType }) {
  const removeToast = useStore((s) => s.removeToast);

  useEffect(() => {
    const t = setTimeout(() => removeToast(toast.id), 3200);
    return () => clearTimeout(t);
  }, [toast.id, removeToast]);

  const colorMap = {
    success: "var(--green)",
    error: "var(--red)",
    info: "var(--accent)",
  };
  const iconMap = { success: "check", error: "x", info: "info" } as const;
  const color = colorMap[toast.type];

  return (
    <div
      className="animate-slide-left"
      style={{
        background: "rgba(16,12,28,0.92)",
        backdropFilter: "blur(32px)",
        WebkitBackdropFilter: "blur(32px)",
        border: "1px solid var(--glass-border)",
        borderRadius: 14,
        padding: "14px 18px",
        display: "flex",
        alignItems: "center",
        gap: 12,
        fontSize: 13,
        color: "var(--t-hi)",
        boxShadow:
          "0 16px 40px rgba(0,0,0,0.45), 0 0 0 1px rgba(255,255,255,0.08), inset 0 1px 0 rgba(255,255,255,0.1)",
        minWidth: 280,
        maxWidth: 360,
        cursor: "pointer",
      }}
      onClick={() => removeToast(toast.id)}
    >
      <div
        style={{
          width: 28,
          height: 28,
          borderRadius: 8,
          background: `${color}22`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <Icon name={iconMap[toast.type]} size={14} color={color} />
      </div>
      <span style={{ fontFamily: "Plus Jakarta Sans", fontWeight: 500 }}>
        {toast.message}
      </span>
    </div>
  );
}

export function ToastContainer() {
  const toasts = useStore((s) => s.toasts);

  if (toasts.length === 0) return null;

  return (
    <div
      style={{
        position: "fixed",
        bottom: 28,
        right: 28,
        zIndex: 999,
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      {toasts.map((t) => (
        <ToastItem key={t.id} toast={t} />
      ))}
    </div>
  );
}
