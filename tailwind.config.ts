import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        syne: ["Syne", "sans-serif"],
        jakarta: ["Plus Jakarta Sans", "sans-serif"],
        mono: ["DM Mono", "monospace"],
      },
      colors: {
        deep: "#06060f",
        accent: {
          DEFAULT: "oklch(65% 0.22 245)",
          dim: "oklch(65% 0.22 245 / 0.35)",
          faint: "oklch(65% 0.22 245 / 0.12)",
          border: "oklch(65% 0.22 245 / 0.4)",
        },
        glass: {
          0: "rgba(255,255,255,0.04)",
          1: "rgba(255,255,255,0.07)",
          2: "rgba(255,255,255,0.11)",
          3: "rgba(255,255,255,0.16)",
          border: "rgba(255,255,255,0.13)",
          "border-hi": "rgba(255,255,255,0.22)",
        },
        text: {
          hi: "rgba(255,255,255,0.95)",
          mid: "rgba(255,255,255,0.55)",
          lo: "rgba(255,255,255,0.28)",
          faint: "rgba(255,255,255,0.12)",
        },
        status: {
          green: "oklch(68% 0.18 155)",
          red: "oklch(62% 0.2 25)",
          amber: "oklch(75% 0.16 75)",
        },
      },
      borderRadius: {
        sm: "8px",
        DEFAULT: "14px",
        lg: "20px",
        xl: "28px",
      },
      backdropBlur: {
        glass: "28px",
        heavy: "48px",
      },
      animation: {
        "fade-up": "fadeUp 280ms cubic-bezier(0.4,0,0.2,1) both",
        "fade-in": "fadeIn 200ms cubic-bezier(0.4,0,0.2,1) both",
        "scale-in": "scaleIn 250ms cubic-bezier(0.34,1.56,0.64,1) both",
        "slide-right": "slideRight 250ms cubic-bezier(0.34,1.56,0.64,1) both",
        "slide-left": "slideLeft 250ms cubic-bezier(0.34,1.56,0.64,1) both",
        spin: "spin 1s linear infinite",
        pulse: "pulse 2s ease-in-out infinite",
        glow: "glow 2s ease-in-out infinite",
        shimmer: "shimmer 2s linear infinite",
      },
      keyframes: {
        fadeUp: {
          from: { opacity: "0", transform: "translateY(8px)" },
          to: { opacity: "1", transform: "none" },
        },
        fadeIn: {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        scaleIn: {
          from: { opacity: "0", transform: "scale(0.95)" },
          to: { opacity: "1", transform: "scale(1)" },
        },
        slideRight: {
          from: { opacity: "0", transform: "translateX(-8px)" },
          to: { opacity: "1", transform: "none" },
        },
        slideLeft: {
          from: { opacity: "0", transform: "translateX(8px)" },
          to: { opacity: "1", transform: "none" },
        },
        glow: {
          "0%,100%": { boxShadow: "0 0 16px oklch(65% 0.22 245 / 0.35)" },
          "50%": { boxShadow: "0 0 32px oklch(65% 0.22 245 / 0.35)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "200% center" },
          "100%": { backgroundPosition: "-200% center" },
        },
      },
      boxShadow: {
        glass:
          "0 8px 32px rgba(0,0,0,0.3), 0 0 0 1px rgba(255,255,255,0.08), inset 0 1px 0 rgba(255,255,255,0.1)",
        "glass-lg":
          "0 20px 60px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.08)",
        accent: "0 0 24px oklch(65% 0.22 245 / 0.4)",
      },
    },
  },
  plugins: [],
} satisfies Config;
