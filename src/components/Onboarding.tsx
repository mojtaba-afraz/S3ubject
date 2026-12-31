import React, { useState, useEffect } from "react";
import { GlassButton } from "./ui/GlassButton";
import { GlassInput } from "./ui/GlassInput";
import { ProviderBadge } from "./ui/ProviderBadge";
import { Icon } from "./ui/Icon";
import { useStore } from "@/store";
import { PROVIDERS } from "@/lib/constants";
import { s3, credentials } from "@/lib/s3";
import type { ProviderId, Connection } from "@/types";

type OnboardPhase = "welcome" | "setup" | "success";

export function Onboarding() {
  const [phase, setPhase] = useState<OnboardPhase>("welcome");
  const [step, setStep] = useState(1);
  const [provider, setProvider] = useState<ProviderId>("aws");
  const [form, setForm] = useState({
    name: "",
    accessKey: "",
    secretKey: "",
    region: "us-east-1",
    endpoint: "",
  });
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState("");
  const [mounted, setMounted] = useState(false);

  const { setOnboarded, addConnection, startTour } = useStore();

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 50);
    return () => clearTimeout(t);
  }, []);

  const needsEndpoint = ["minio", "r2", "custom", "do", "wasabi"].includes(provider);

  async function handleConnect() {
    const accessKey = form.accessKey.trim();
    const secretKey = form.secretKey.trim();
    if (!accessKey || !secretKey) {
      setError("Access key and secret key are required.");
      return;
    }
    setError("");
    setConnecting(true);

    const id = `c_${Date.now()}`;
    const region = form.region.trim() || "us-east-1";
    const endpoint = form.endpoint.trim();
    try {
      // Check the keys before saving, then keep them in the system keychain
      // only; they never enter the store.
      const buckets = await s3.testConnection({ region, endpoint, accessKey, secretKey });
      await credentials.save(id, accessKey, secretKey);
      const conn: Connection = {
        id,
        name: form.name.trim() || `${PROVIDERS[provider].name} Connection`,
        provider,
        region,
        endpoint,
        status: "connected",
        buckets: buckets.length,
        size: "—",
      };
      addConnection(conn);
      setPhase("success");
    } catch (err) {
      setError(String(err).replace(/^Error: /, ""));
    } finally {
      setConnecting(false);
    }
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 800,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {/* Animated orbs */}
      <div
        style={{
          position: "absolute",
          width: 700,
          height: 700,
          borderRadius: "50%",
          background: "radial-gradient(circle, rgba(108,60,255,0.35) 0%, transparent 70%)",
          top: "-200px",
          left: "-150px",
          filter: "blur(60px)",
          animation: "orbFloat 8s ease-in-out infinite",
        }}
      />
      <div
        style={{
          position: "absolute",
          width: 500,
          height: 500,
          borderRadius: "50%",
          background: "radial-gradient(circle, rgba(0,168,255,0.25) 0%, transparent 70%)",
          bottom: "-100px",
          right: "-100px",
          filter: "blur(60px)",
          animation: "orbFloat 10s ease-in-out infinite 2s",
        }}
      />
      <div
        style={{
          position: "absolute",
          width: 400,
          height: 400,
          borderRadius: "50%",
          background: "radial-gradient(circle, rgba(255,80,160,0.2) 0%, transparent 70%)",
          top: "30%",
          right: "10%",
          filter: "blur(60px)",
          animation: "orbFloat 12s ease-in-out infinite 4s",
        }}
      />

      {/* Content */}
      <div
        style={{
          position: "relative",
          zIndex: 1,
          opacity: mounted ? 1 : 0,
          transform: mounted ? "none" : "translateY(20px)",
          transition: "all 600ms var(--ease)",
          width: "100%",
          display: "flex",
          justifyContent: "center",
        }}
      >
        {phase === "welcome" && <WelcomePhase onStart={() => setPhase("setup")} />}
        {phase === "setup" && (
          <SetupPhase
            step={step}
            setStep={setStep}
            provider={provider}
            setProvider={setProvider}
            form={form}
            setForm={setForm}
            needsEndpoint={needsEndpoint}
            connecting={connecting}
            error={error}
            onConnect={handleConnect}
          />
        )}
        {phase === "success" && (
          <SuccessPhase
            onSkip={() => setOnboarded(true)}
            onTour={() => {
              setOnboarded(true);
              setTimeout(() => startTour(), 400);
            }}
          />
        )}
      </div>
    </div>
  );
}

/* ─── Welcome Phase ──────────────────────────────────────────────── */

function WelcomePhase({ onStart }: { onStart: () => void }) {
  return (
    <div
      className="animate-fade-up"
      style={{ textAlign: "center", maxWidth: 560, padding: "0 24px" }}
    >
      {/* Logo */}
      <div style={{ marginBottom: 32, display: "inline-flex", alignItems: "center", gap: 14 }}>
        <div
          style={{
            width: 64,
            height: 64,
            borderRadius: 18,
            background: "linear-gradient(135deg, oklch(65% 0.22 245), oklch(65% 0.22 295))",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 0 40px oklch(65% 0.22 245 / 0.5)",
          }}
        >
          <span style={{ fontSize: 28, fontWeight: 800, color: "#fff", fontFamily: "Syne" }}>
            S3
          </span>
        </div>
        <div style={{ textAlign: "left" }}>
          <div style={{ fontSize: 32, fontWeight: 800, fontFamily: "Syne", color: "var(--t-hi)", letterSpacing: "-0.02em" }}>
            S3ubject
          </div>
          <div style={{ fontSize: 13, color: "var(--t-mid)", fontFamily: "Plus Jakarta Sans" }}>
            Luxury S3 Storage Manager
          </div>
        </div>
      </div>

      <h1
        style={{
          fontFamily: "Syne",
          fontSize: 48,
          fontWeight: 800,
          color: "var(--t-hi)",
          lineHeight: 1.1,
          letterSpacing: "-0.03em",
          marginBottom: 16,
          background: "linear-gradient(135deg, #fff 0%, rgba(255,255,255,0.6) 100%)",
          WebkitBackgroundClip: "text",
          WebkitTextFillColor: "transparent",
        }}
      >
        Your S3 storage,{" "}
        <span
          style={{
            background: "linear-gradient(135deg, oklch(65% 0.22 245), oklch(65% 0.22 295))",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
          }}
        >
          elevated.
        </span>
      </h1>

      <p style={{ fontSize: 15, color: "var(--t-mid)", marginBottom: 40, lineHeight: 1.7 }}>
        Connect and manage any S3-compatible storage with a beautiful, unified interface.
        AWS, R2, B2, MinIO, and more — all in one place.
      </p>

      {/* Provider badges */}
      <div
        style={{
          display: "flex",
          gap: 10,
          justifyContent: "center",
          flexWrap: "wrap",
          marginBottom: 48,
        }}
      >
        {(Object.keys(PROVIDERS) as ProviderId[]).map((p) => (
          <div
            key={p}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "8px 14px",
              background: "var(--glass-1)",
              border: "1px solid var(--glass-border)",
              borderRadius: 20,
              backdropFilter: "blur(12px)",
            }}
          >
            <ProviderBadge provider={p} size={20} />
            <span style={{ fontSize: 12, color: "var(--t-mid)", fontFamily: "Plus Jakarta Sans" }}>
              {PROVIDERS[p].name}
            </span>
          </div>
        ))}
      </div>

      <GlassButton
        accent
        onClick={onStart}
        style={{ padding: "14px 40px", fontSize: 15, borderRadius: 14, gap: 10 }}
      >
        Get Started <Icon name="arrowDown" size={16} color="#fff" style={{ transform: "rotate(-90deg)" }} />
      </GlassButton>
    </div>
  );
}

/* ─── Setup Phase ────────────────────────────────────────────────── */

interface SetupPhaseProps {
  step: number;
  setStep: (n: number) => void;
  provider: ProviderId;
  setProvider: (p: ProviderId) => void;
  form: { name: string; accessKey: string; secretKey: string; region: string; endpoint: string };
  setForm: React.Dispatch<React.SetStateAction<SetupPhaseProps["form"]>>;
  needsEndpoint: boolean;
  connecting: boolean;
  error: string;
  onConnect: () => void;
}

function SetupPhase({
  step,
  setStep,
  provider,
  setProvider,
  form,
  setForm,
  needsEndpoint,
  connecting,
  error,
  onConnect,
}: SetupPhaseProps) {
  const f = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((p) => ({ ...p, [k]: e.target.value }));

  return (
    <div
      className="animate-scale-in"
      style={{
        background: "rgba(12,10,24,0.88)",
        backdropFilter: "blur(48px) saturate(180%)",
        WebkitBackdropFilter: "blur(48px) saturate(180%)",
        border: "1px solid var(--glass-border)",
        borderRadius: 28,
        padding: 40,
        width: 560,
        maxWidth: "92vw",
        boxShadow: "0 40px 100px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.08), inset 0 1px 0 rgba(255,255,255,0.1)",
      }}
    >
      {/* Step indicator */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 28 }}>
        {[1, 2].map((s) => (
          <div
            key={s}
            style={{
              height: 3,
              flex: 1,
              borderRadius: 2,
              background: step >= s ? "var(--accent)" : "var(--glass-2)",
              transition: "background 300ms",
            }}
          />
        ))}
      </div>

      {step === 1 ? (
        <>
          <h2
            style={{
              fontFamily: "Syne",
              fontSize: 22,
              fontWeight: 700,
              color: "var(--t-hi)",
              marginBottom: 8,
            }}
          >
            Choose your provider
          </h2>
          <p style={{ fontSize: 13, color: "var(--t-mid)", marginBottom: 24 }}>
            Select the S3-compatible storage you want to connect.
          </p>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 8,
              marginBottom: 28,
            }}
          >
            {(Object.entries(PROVIDERS) as [ProviderId, (typeof PROVIDERS)[ProviderId]][]).map(
              ([key, p]) => {
                const active = provider === key;
                return (
                  <button
                    key={key}
                    onClick={() => setProvider(key)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: "14px 16px",
                      background: active ? "var(--accent-faint)" : "var(--glass-0)",
                      border: `1px solid ${active ? "var(--accent-border)" : "var(--glass-border)"}`,
                      borderRadius: 12,
                      cursor: "pointer",
                      textAlign: "left",
                      transition: "all 180ms var(--ease)",
                      boxShadow: active
                        ? "0 0 0 1px var(--accent-border), inset 0 1px 0 rgba(255,255,255,0.08)"
                        : undefined,
                    }}
                  >
                    <ProviderBadge provider={key} size={30} />
                    <span
                      style={{
                        fontSize: 12,
                        color: "var(--t-hi)",
                        fontFamily: "Plus Jakarta Sans",
                        fontWeight: 600,
                      }}
                    >
                      {p.name}
                    </span>
                    {active && (
                      <Icon
                        name="check"
                        size={13}
                        color="var(--accent)"
                        style={{ marginLeft: "auto" }}
                      />
                    )}
                  </button>
                );
              }
            )}
          </div>

          <GlassButton
            accent
            onClick={() => setStep(2)}
            style={{ width: "100%", padding: "13px", fontSize: 14 }}
          >
            Continue <Icon name="chevronR" size={15} color="#fff" />
          </GlassButton>
        </>
      ) : (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 24 }}>
            <ProviderBadge provider={provider} size={36} />
            <div>
              <h2
                style={{
                  fontFamily: "Syne",
                  fontSize: 20,
                  fontWeight: 700,
                  color: "var(--t-hi)",
                }}
              >
                {PROVIDERS[provider].name}
              </h2>
              <p style={{ fontSize: 12, color: "var(--t-mid)" }}>Enter your credentials</p>
            </div>
          </div>

          <GlassInput
            label="Connection Name"
            value={form.name}
            onChange={f("name")}
            placeholder={`My ${PROVIDERS[provider].name}`}
          />
          <GlassInput
            label="Access Key ID"
            value={form.accessKey}
            onChange={f("accessKey")}
            placeholder="AKIAIOSFODNN7EXAMPLE"
            mono
          />
          <GlassInput
            label="Secret Access Key"
            value={form.secretKey}
            onChange={f("secretKey")}
            placeholder="wJalrXUtnFEMI/K7MDENG"
            type="password"
            mono
          />
          <GlassInput
            label="Region"
            value={form.region}
            onChange={f("region")}
            placeholder="us-east-1"
          />
          {needsEndpoint && (
            <GlassInput
              label="Endpoint URL"
              value={form.endpoint}
              onChange={f("endpoint")}
              placeholder="https://..."
            />
          )}

          {error && (
            <div
              role="alert"
              style={{
                padding: "10px 12px",
                borderRadius: 10,
                background: "rgba(232,88,88,0.12)",
                border: "1px solid rgba(232,88,88,0.35)",
                color: "#FF8A8A",
                fontSize: 12.5,
                lineHeight: 1.5,
                wordBreak: "break-word",
              }}
            >
              {error}
            </div>
          )}

          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <GlassButton onClick={() => setStep(1)} style={{ flex: 1, padding: "13px" }}>
              <Icon name="chevronR" size={14} style={{ transform: "rotate(180deg)" }} />
              Back
            </GlassButton>
            <GlassButton
              accent
              onClick={onConnect}
              disabled={connecting}
              style={{ flex: 2, padding: "13px", fontSize: 14 }}
            >
              {connecting ? (
                <>
                  <div
                    style={{
                      width: 14,
                      height: 14,
                      border: "2px solid rgba(255,255,255,0.3)",
                      borderTop: "2px solid #fff",
                      borderRadius: "50%",
                      animation: "spin 0.8s linear infinite",
                    }}
                  />
                  Connecting…
                </>
              ) : (
                <>
                  Connect Storage <Icon name="zap" size={14} color="#fff" />
                </>
              )}
            </GlassButton>
          </div>
        </>
      )}
    </div>
  );
}

/* ─── Success Phase ──────────────────────────────────────────────── */

function SuccessPhase({
  onSkip,
  onTour,
}: {
  onSkip: () => void;
  onTour: () => void;
}) {
  return (
    <div
      className="animate-scale-in"
      style={{ textAlign: "center", maxWidth: 440, padding: "0 24px" }}
    >
      <div
        style={{
          width: 80,
          height: 80,
          borderRadius: "50%",
          background: "oklch(68% 0.18 155 / 0.15)",
          border: "1px solid oklch(68% 0.18 155 / 0.4)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          margin: "0 auto 28px",
          boxShadow: "0 0 40px oklch(68% 0.18 155 / 0.3)",
        }}
      >
        <Icon name="check" size={36} color="var(--green)" />
      </div>

      <h2
        style={{
          fontFamily: "Syne",
          fontSize: 32,
          fontWeight: 800,
          color: "var(--t-hi)",
          marginBottom: 12,
          letterSpacing: "-0.02em",
        }}
      >
        You're all set!
      </h2>
      <p style={{ fontSize: 15, color: "var(--t-mid)", marginBottom: 40, lineHeight: 1.7 }}>
        Your storage is connected and ready to explore. Take a quick tour to discover all
        the features.
      </p>

      <div style={{ display: "flex", gap: 12, justifyContent: "center" }}>
        <GlassButton onClick={onSkip} style={{ padding: "12px 24px" }}>
          Skip Tour
        </GlassButton>
        <GlassButton
          accent
          onClick={onTour}
          style={{ padding: "12px 28px", gap: 8 }}
        >
          <Icon name="sparkles" size={15} color="#fff" />
          Take the Tour
        </GlassButton>
      </div>
    </div>
  );
}
