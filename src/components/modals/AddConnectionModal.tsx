import React, { useState } from "react";
import { Modal } from "../ui/Modal";
import { GlassButton } from "../ui/GlassButton";
import { GlassInput } from "../ui/GlassInput";
import { ProviderBadge } from "../ui/ProviderBadge";
import { Icon } from "../ui/Icon";
import { useStore } from "@/store";
import { PROVIDERS } from "@/lib/constants";
import { s3, credentials } from "@/lib/s3";
import type { ProviderId, Connection } from "@/types";

interface AddConnectionModalProps {
  onClose: () => void;
}

type Step = 1 | 2;

export function AddConnectionModal({ onClose }: AddConnectionModalProps) {
  const [step, setStep] = useState<Step>(1);
  const [provider, setProvider] = useState<ProviderId>("aws");
  const [form, setForm] = useState({
    name: "",
    accessKey: "",
    secretKey: "",
    region: "us-east-1",
    endpoint: "",
  });
  const [status, setStatus] = useState<"idle" | "testing" | "success" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");

  const { addConnection, setBuckets, updateConnectionStatus, addToast } = useStore();

  const needsEndpoint = ["minio", "r2", "custom", "do", "wasabi"].includes(provider);

  const f =
    (k: keyof typeof form) =>
    (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm((p) => ({ ...p, [k]: e.target.value }));

  async function handleConnect() {
    if (!form.accessKey.trim() || !form.secretKey.trim()) {
      setErrorMsg("Access key and secret key are required.");
      setStatus("error");
      return;
    }

    setStatus("testing");
    setErrorMsg("");

    const connId = `c_${Date.now()}`;
    const conn: Connection = {
      id: connId,
      name: form.name.trim() || PROVIDERS[provider].name,
      provider,
      region: form.region.trim() || "us-east-1",
      endpoint: form.endpoint.trim(),
      status: "connecting",
      buckets: 0,
      size: "—",
    };

    try {
      // Verify the keys and list buckets in one shot, then keep the keys in
      // the system keychain only; they never enter the store.
      const bucketInfos = await s3.testConnection({
        region: conn.region,
        endpoint: conn.endpoint,
        accessKey: form.accessKey.trim(),
        secretKey: form.secretKey.trim(),
      });
      await credentials.save(connId, form.accessKey.trim(), form.secretKey.trim());

      const buckets = bucketInfos.map((b) => ({
        id: b.name,
        name: b.name,
        region: conn.region,
        size: "—",
        objects: 0,
        created: b.creation_date ?? "—",
        connectionId: connId,
      }));

      const finalConn: Connection = {
        ...conn,
        status: "connected",
        buckets: buckets.length,
      };

      addConnection(finalConn);
      setBuckets(connId, buckets);
      updateConnectionStatus(connId, "connected");

      setStatus("success");
      addToast(`Connected to ${finalConn.name} — ${buckets.length} bucket${buckets.length !== 1 ? "s" : ""} found`);

      setTimeout(onClose, 800);
    } catch (err) {
      setStatus("error");
      setErrorMsg(String(err).replace(/^Error: /, ""));
    }
  }

  return (
    <Modal
      title={step === 1 ? "Add Connection" : "Connection Details"}
      subtitle={step === 2 ? PROVIDERS[provider]?.name : undefined}
      onClose={onClose}
      width={540}
    >
      {/* Step bar */}
      <div style={{ display: "flex", gap: 8, marginBottom: 24 }}>
        {[1, 2].map((s) => (
          <div
            key={s}
            style={{
              flex: 1,
              height: 3,
              borderRadius: 2,
              background: step >= s ? "var(--accent)" : "var(--glass-2)",
              transition: "background 300ms",
            }}
          />
        ))}
      </div>

      {step === 1 ? (
        <>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 8,
              marginBottom: 24,
            }}
          >
            {(
              Object.entries(PROVIDERS) as [
                ProviderId,
                (typeof PROVIDERS)[ProviderId]
              ][]
            ).map(([key, p]) => {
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
            })}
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
            placeholder="••••••••••••••••"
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

          {/* Error message */}
          {status === "error" && errorMsg && (
            <div
              style={{
                padding: "10px 14px",
                background: "rgba(220,60,60,0.08)",
                border: "1px solid rgba(220,60,60,0.3)",
                borderRadius: 10,
                marginTop: 4,
                marginBottom: 4,
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
              }}
            >
              <Icon name="x" size={13} color="var(--red)" style={{ marginTop: 1, flexShrink: 0 }} />
              <span
                style={{
                  fontSize: 12,
                  color: "var(--red)",
                  fontFamily: "Plus Jakarta Sans",
                  lineHeight: 1.5,
                  wordBreak: "break-word",
                }}
              >
                {errorMsg}
              </span>
            </div>
          )}

          {/* Success message */}
          {status === "success" && (
            <div
              style={{
                padding: "10px 14px",
                background: "rgba(60,180,80,0.08)",
                border: "1px solid rgba(60,180,80,0.3)",
                borderRadius: 10,
                marginTop: 4,
                marginBottom: 4,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <Icon name="check" size={13} color="var(--green)" />
              <span style={{ fontSize: 12, color: "var(--green)", fontFamily: "Plus Jakarta Sans" }}>
                Connected successfully!
              </span>
            </div>
          )}

          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <GlassButton
              onClick={() => {
                setStep(1);
                setStatus("idle");
                setErrorMsg("");
              }}
              style={{ flex: 1, padding: "13px" }}
            >
              <Icon
                name="chevronR"
                size={14}
                style={{ transform: "rotate(180deg)" }}
              />
              Back
            </GlassButton>
            <GlassButton
              accent
              onClick={handleConnect}
              disabled={status === "testing" || status === "success"}
              style={{ flex: 2, padding: "13px", fontSize: 14 }}
            >
              {status === "testing" ? (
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
              ) : status === "success" ? (
                <>
                  <Icon name="check" size={14} color="#fff" />
                  Connected!
                </>
              ) : (
                <>
                  Connect <Icon name="zap" size={14} color="#fff" />
                </>
              )}
            </GlassButton>
          </div>
        </>
      )}
    </Modal>
  );
}
