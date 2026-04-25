import React, { useState } from "react";

interface GlassInputProps {
  label?: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  placeholder?: string;
  type?: string;
  mono?: boolean;
  required?: boolean;
  autoFocus?: boolean;
}

export function GlassInput({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  mono = false,
  required,
  autoFocus,
}: GlassInputProps) {
  const [focus, setFocus] = useState(false);

  return (
    <div style={{ marginBottom: 16 }}>
      {label && (
        <label
          style={{
            display: "block",
            fontSize: 11,
            color: "var(--t-mid)",
            marginBottom: 6,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            fontFamily: "Plus Jakarta Sans",
          }}
        >
          {label}
        </label>
      )}
      <input
        type={type}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        required={required}
        autoFocus={autoFocus}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        style={{
          width: "100%",
          padding: "11px 14px",
          background: focus ? "var(--glass-2)" : "var(--glass-1)",
          backdropFilter: "blur(12px)",
          WebkitBackdropFilter: "blur(12px)",
          border: `1px solid ${focus ? "var(--accent-border)" : "var(--glass-border)"}`,
          borderRadius: 10,
          color: "var(--t-hi)",
          fontSize: 13,
          fontFamily: mono ? "DM Mono" : "Plus Jakarta Sans",
          outline: "none",
          transition: "all 180ms var(--ease)",
          boxShadow: focus ? "0 0 0 3px var(--accent-faint)" : undefined,
        }}
      />
    </div>
  );
}
