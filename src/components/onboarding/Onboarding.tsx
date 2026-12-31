import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { ArrowLeft, CheckCircle2, KeyRound, Layers, Sparkles } from "lucide-react";
import { useStore } from "@/store";
import { Button } from "@/components/ui/button";
import { LogoMark, Wordmark } from "@/components/brand/Logo";
import { ConnectionForm, type SavedResult } from "@/components/connections/ConnectionForm";

type Step = "welcome" | "connect" | "done";

/** First run: welcome → connect → done. Every step can be skipped. */
export function Onboarding() {
  const { t } = useTranslation();
  const set = useStore((s) => s.set);
  const hasConnections = useStore((s) => s.connections.length > 0);
  const [step, setStep] = useState<Step>("welcome");
  const [saved, setSaved] = useState<SavedResult | null>(null);

  const finish = (tour: boolean) => {
    set({
      onboarded: true,
      screen: "explorer",
      tourStep: tour ? 0 : null,
      ...(saved ? { selectedConnectionId: saved.connection.id, selectedBucket: null, path: [] } : {}),
    });
  };

  return (
    <div className="flex h-full flex-col bg-background">
      <div data-tauri-drag-region className="h-13 shrink-0" />
      <div className="flex min-h-0 flex-1 items-start justify-center overflow-y-auto px-6 pb-10">
        <div className="w-full max-w-xl pt-[6vh]">
          {step === "welcome" && (
            <div className="text-center">
              <LogoMark className="mx-auto mb-6 size-16 drop-shadow-md" title="S3ubject" />
              <h1 className="text-2xl font-semibold tracking-tight text-balance">
                <Trans i18nKey="onboarding.welcomeTitle" components={{ brand: <Wordmark /> }} />
              </h1>
              <p className="mx-auto mt-3 max-w-md text-pretty text-muted-foreground">{t("onboarding.welcomeBody")}</p>
              <ul className="mx-auto mt-8 max-w-sm space-y-3 text-start text-sm">
                <Point icon={<Layers />} text={t("onboarding.point1")} />
                <Point icon={<KeyRound />} text={t("onboarding.point2")} />
                <Point icon={<Sparkles />} text={t("onboarding.point3")} />
              </ul>
              <div className="mt-10 flex flex-col items-center gap-2">
                <Button size="lg" className="px-5" onClick={() => setStep("connect")} autoFocus>
                  {hasConnections ? t("onboarding.startMore") : t("onboarding.start")}
                </Button>
                <Button variant="ghost" onClick={() => finish(false)}>
                  {t("onboarding.skip")}
                </Button>
              </div>
            </div>
          )}

          {step === "connect" && (
            <div>
              <Button variant="ghost" size="sm" className="-ms-2 mb-4" onClick={() => setStep("welcome")}>
                <ArrowLeft className="rtl:-scale-x-100" /> {t("common.back")}
              </Button>
              <h1 className="text-xl font-semibold tracking-tight">{t("onboarding.connectTitle")}</h1>
              <p className="mt-1 mb-6 text-sm text-muted-foreground">{t("onboarding.connectBody")}</p>
              <div className="rounded-xl border bg-card p-5">
                <ConnectionForm
                  onCancel={() => finish(false)}
                  cancelLabel={t("onboarding.skip")}
                  onSaved={(r) => {
                    setSaved(r);
                    setStep("done");
                  }}
                />
              </div>
            </div>
          )}

          {step === "done" && saved && (
            <div className="text-center">
              <CheckCircle2 className="mx-auto mb-5 size-14 text-success" aria-hidden />
              <h1 className="text-2xl font-semibold tracking-tight">
                {saved.bucketCount == null ? t("onboarding.doneTitleSaved") : t("onboarding.doneTitle")}
              </h1>
              <p className="mt-2 text-muted-foreground">
                {saved.bucketCount == null
                  ? t("onboarding.doneNoList", { name: saved.connection.name })
                  : t("onboarding.doneBody", { name: saved.connection.name, count: saved.bucketCount })}
              </p>
              <div className="mt-8 flex flex-col items-center gap-2">
                <Button size="lg" className="px-5" onClick={() => finish(false)} autoFocus>
                  {t("onboarding.open")}
                </Button>
                <Button variant="ghost" onClick={() => finish(true)}>
                  {t("onboarding.tour")}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Point({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <li className="flex items-center gap-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-link [&_svg]:size-4">{icon}</span>
      {text}
    </li>
  );
}
