import React from "react";
import { useStore } from "@/store";
import { TOUR_STEPS } from "@/lib/constants";
import { GlassButton } from "./ui/GlassButton";
import { Icon } from "./ui/Icon";

export function TourOverlay() {
  const { tourActive, tourStep, nextTourStep, endTour } = useStore();

  if (!tourActive) return null;

  const step = TOUR_STEPS[tourStep];
  const isLast = tourStep >= TOUR_STEPS.length - 1;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 850,
        pointerEvents: "none",
      }}
    >
      {/* Dimming overlay */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: "rgba(0,0,0,0.65)",
          backdropFilter: "blur(2px)",
          WebkitBackdropFilter: "blur(2px)",
          pointerEvents: "auto",
        }}
      />

      {/* Tour card */}
      <div
        className="animate-fade-up"
        style={{
          position: "absolute",
          bottom: 80,
          left: "50%",
          transform: "translateX(-50%)",
          width: 400,
          background: "rgba(12,10,24,0.95)",
          backdropFilter: "blur(48px)",
          WebkitBackdropFilter: "blur(48px)",
          border: "1px solid var(--glass-border-hi)",
          borderRadius: 20,
          padding: "20px 24px",
          boxShadow: "0 24px 60px rgba(0,0,0,0.6), var(--accent-glow)",
          pointerEvents: "auto",
        }}
      >
        {/* Step indicator */}
        <div style={{ display: "flex", gap: 5, marginBottom: 14 }}>
          {TOUR_STEPS.map((_, i) => (
            <div
              key={i}
              style={{
                height: 3,
                flex: 1,
                borderRadius: 2,
                background: i <= tourStep ? "var(--accent)" : "var(--glass-2)",
                transition: "background 300ms",
              }}
            />
          ))}
        </div>

        <h3
          style={{
            fontFamily: "Syne",
            fontSize: 16,
            fontWeight: 700,
            color: "var(--t-hi)",
            marginBottom: 6,
          }}
        >
          {step.title}
        </h3>
        <p
          style={{
            fontSize: 13,
            color: "var(--t-mid)",
            lineHeight: 1.6,
            fontFamily: "Plus Jakarta Sans",
            marginBottom: 18,
          }}
        >
          {step.body}
        </p>

        <div style={{ display: "flex", gap: 8 }}>
          <GlassButton small onClick={endTour} style={{ flex: 1 }}>
            Skip Tour
          </GlassButton>
          <GlassButton accent small onClick={nextTourStep} style={{ flex: 2 }}>
            {isLast ? (
              <>
                <Icon name="check" size={13} color="#fff" />
                Finish
              </>
            ) : (
              <>
                Next <Icon name="chevronR" size={13} color="#fff" />
              </>
            )}
          </GlassButton>
        </div>

        <p style={{ fontSize: 10, color: "var(--t-faint)", textAlign: "center", marginTop: 10, fontFamily: "Plus Jakarta Sans" }}>
          {tourStep + 1} of {TOUR_STEPS.length}
        </p>
      </div>
    </div>
  );
}
