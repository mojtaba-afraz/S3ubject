import React, { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import type { CtxMenuEntry } from "@/types";

interface ContextMenuProps {
  x: number;
  y: number;
  items: CtxMenuEntry[];
  onClose: () => void;
}

export function ContextMenu({ x, y, items, onClose }: ContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const escHandler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", handler);
    document.addEventListener("keydown", escHandler);
    return () => {
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("keydown", escHandler);
    };
  }, [onClose]);

  // Adjust position to prevent overflow
  const adjustedX = Math.min(x, window.innerWidth - 220);
  const adjustedY = Math.min(y, window.innerHeight - items.length * 40 - 20);

  return (
    <div
      ref={ref}
      className="animate-scale-in"
      style={{
        position: "fixed",
        left: adjustedX,
        top: adjustedY,
        zIndex: 900,
        background: "rgba(18,14,32,0.85)",
        backdropFilter: "blur(32px) saturate(160%)",
        WebkitBackdropFilter: "blur(32px) saturate(160%)",
        border: "1px solid var(--glass-border)",
        borderRadius: 12,
        padding: "6px",
        minWidth: 200,
        boxShadow:
          "0 20px 60px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.06)",
      }}
    >
      {items.map((item, i) =>
        item === "---" ? (
          <div
            key={i}
            style={{
              height: 1,
              background: "var(--glass-border)",
              margin: "4px 0",
            }}
          />
        ) : (
          <CtxItem key={i} item={item} onClose={onClose} />
        )
      )}
    </div>
  );
}

function CtxItem({
  item,
  onClose,
}: {
  item: Exclude<CtxMenuEntry, "---">;
  onClose: () => void;
}) {
  const [hov, setHov] = useState(false);
  return (
    <button
      onClick={() => {
        item.action();
        onClose();
      }}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        width: "100%",
        padding: "8px 12px",
        background: hov ? "var(--glass-2)" : "transparent",
        border: "none",
        cursor: "pointer",
        borderRadius: 8,
        color: item.danger ? "var(--red)" : "var(--t-hi)",
        fontSize: 13,
        fontFamily: "Plus Jakarta Sans",
        textAlign: "left",
        transition: "background 120ms",
      }}
    >
      {item.icon && (
        <Icon
          name={item.icon as Parameters<typeof Icon>[0]["name"]}
          size={13}
          color={item.danger ? "var(--red)" : "var(--t-mid)"}
        />
      )}
      {item.label}
    </button>
  );
}
