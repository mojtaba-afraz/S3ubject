import React, { useState } from "react";

interface GlassButtonProps {
  children: React.ReactNode;
  onClick?: () => void;
  accent?: boolean;
  danger?: boolean;
  small?: boolean;
  disabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
  type?: "button" | "submit" | "reset";
}

export function GlassButton({
  children,
  onClick,
  accent = false,
  danger = false,
  small = false,
  disabled = false,
  className = "",
  style = {},
  type = "button",
}: GlassButtonProps) {
  const [hov, setHov] = useState(false);

  const bg = accent
    ? hov
      ? "var(--accent)"
      : "var(--accent-faint)"
    : danger
    ? hov
      ? "rgba(220,60,60,0.25)"
      : "rgba(220,60,60,0.1)"
    : hov
    ? "var(--glass-2)"
    : "var(--glass-1)";

  const border = accent
    ? "1px solid var(--accent-border)"
    : danger
    ? "1px solid rgba(220,60,60,0.3)"
    : "1px solid var(--glass-border)";

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      className={className}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        padding: small ? "6px 12px" : "9px 18px",
        background: bg,
        backdropFilter: "blur(12px)",
        WebkitBackdropFilter: "blur(12px)",
        border,
        borderRadius: small ? 8 : 10,
        color: accent ? "#fff" : danger ? "var(--red)" : "var(--t-hi)",
        fontSize: small ? 11 : 13,
        fontWeight: 600,
        fontFamily: "Plus Jakarta Sans",
        cursor: disabled ? "not-allowed" : "pointer",
        transition: "all 180ms var(--ease)",
        letterSpacing: "0.02em",
        opacity: disabled ? 0.5 : 1,
        boxShadow: accent && hov ? "var(--accent-glow)" : undefined,
        ...style,
      }}
    >
      {children}
    </button>
  );
}
