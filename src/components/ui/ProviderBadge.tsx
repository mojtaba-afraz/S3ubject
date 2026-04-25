import React from "react";
import type { ProviderId } from "@/types";
import { PROVIDERS } from "@/lib/constants";

interface ProviderBadgeProps {
  provider: ProviderId;
  size?: number;
}

export function ProviderBadge({ provider, size = 22 }: ProviderBadgeProps) {
  const p = PROVIDERS[provider] ?? PROVIDERS.custom;
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        flexShrink: 0,
        background: `linear-gradient(135deg,${p.grad})`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        boxShadow: `0 2px 10px ${p.color}44`,
      }}
    >
      <span
        style={{
          fontSize: size * 0.33,
          fontWeight: 800,
          color: "#fff",
          fontFamily: "Plus Jakarta Sans",
          letterSpacing: "-0.03em",
        }}
      >
        {p.abbr}
      </span>
    </div>
  );
}
