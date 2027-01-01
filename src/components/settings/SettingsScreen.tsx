import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { getVersion } from "@tauri-apps/api/app";
import { useEffect, useState } from "react";
import { Check, ExternalLink, Monitor, Moon, Sun } from "lucide-react";
import { useStore } from "@/store";
import { actions } from "@/lib/actions";
import { ACCENTS, ACCENT_SWATCH, APP_REPO_URL, APP_WEBSITE_URL } from "@/lib/constants";
import { notify } from "@/lib/notify";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import { RadioGroup } from "@/components/ui/radio-group";
import { LogoMark, Wordmark } from "@/components/brand/Logo";
import { PageHeader } from "@/components/shell/PageHeader";
import { openExternal } from "@/lib/system";
import { transfers } from "@/lib/s3";
import { formatNumber } from "@/lib/format";
import type { AccentColor, ThemeMode } from "@/types";

export function SettingsScreen() {
  const { t } = useTranslation();
  const theme = useStore((s) => s.theme);
  const accent = useStore((s) => s.accent);
  const language = useStore((s) => s.language);
  const welcomeNextStart = useStore((s) => s.welcomeNextStart);
  const concurrency = useStore((s) => s.transferConcurrency);
  const set = useStore((s) => s.set);
  const [version, setVersion] = useState("");
  useEffect(() => {
    getVersion().then(setVersion, () => setVersion(""));
  }, []);

  return (
    <>
      <PageHeader title={t("settings.title")} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-2xl space-y-8 p-8">
          <Section title={t("settings.appearance")}>
            <Row label={t("settings.theme")} id="theme">
              <ToggleGroup
                type="single"
                variant="outline"
                size="sm"
                value={theme}
                onValueChange={(v) => v && set({ theme: v as ThemeMode })}
                aria-labelledby="theme"
              >
                <ToggleGroupItem value="system" className="px-3">
                  <Monitor /> {t("settings.themeSystem")}
                </ToggleGroupItem>
                <ToggleGroupItem value="light" className="px-3">
                  <Sun /> {t("settings.themeLight")}
                </ToggleGroupItem>
                <ToggleGroupItem value="dark" className="px-3">
                  <Moon /> {t("settings.themeDark")}
                </ToggleGroupItem>
              </ToggleGroup>
            </Row>
            <Row label={t("settings.accent")} id="accent">
              <RadioGroup
                value={accent}
                onValueChange={(v) => set({ accent: v as AccentColor })}
                aria-labelledby="accent"
                className="flex w-auto gap-2"
              >
                {ACCENTS.map((a) => (
                  <RadioGroupPrimitive.Item
                    key={a}
                    value={a}
                    aria-label={t(`settings.accents.${a}`)}
                    title={t(`settings.accents.${a}`)}
                    className={cn(
                      "flex size-7 items-center justify-center rounded-full ring-offset-2 ring-offset-background outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      accent === a && "ring-2 ring-foreground/60"
                    )}
                    style={{ backgroundColor: ACCENT_SWATCH[a] }}
                  >
                    {accent === a && <Check className="size-3.5 text-white" aria-hidden />}
                  </RadioGroupPrimitive.Item>
                ))}
              </RadioGroup>
            </Row>
            <Row label={t("settings.language")} id="language">
              <Select value={language} onValueChange={(v) => set({ language: v as "en" })}>
                <SelectTrigger className="w-48" aria-labelledby="language">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="en">English</SelectItem>
                  <SelectItem value="fa" disabled>
                    {t("settings.persianSoon")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </Row>
          </Section>

          <Section title={t("settings.transfers")}>
            <Row label={t("settings.concurrency")} description={t("settings.concurrencyBody")} id="concurrency">
              <Select
                value={String(concurrency)}
                onValueChange={(v) => {
                  const n = Number(v);
                  set({ transferConcurrency: n });
                  void transfers.setConcurrency(n).catch(() => {});
                }}
              >
                <SelectTrigger className="w-24" aria-labelledby="concurrency">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {formatNumber(n)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Row>
          </Section>

          <Section title={t("settings.general")}>
            <Row label={t("settings.welcome")} description={t("settings.welcomeBody")}>
              {welcomeNextStart ? (
                <Button variant="outline" size="sm" onClick={() => set({ welcomeNextStart: false })}>
                  {t("settings.welcomeUndo")}
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    set({ welcomeNextStart: true });
                    notify.info(t("settings.welcomeDone"));
                  }}
                >
                  {t("settings.welcomeAction")}
                </Button>
              )}
            </Row>
            <Row label={t("nav.shortcuts")} description={t("settings.shortcutsBody")}>
              <Button variant="outline" size="sm" onClick={actions.shortcuts}>
                {t("nav.shortcuts")}
              </Button>
            </Row>
          </Section>

          <Section title={t("settings.about")}>
            <div className="flex items-center gap-4 py-2">
              <LogoMark className="size-12" />
              <div className="min-w-0 flex-1">
                <Wordmark className="text-lg" />
                <p className="text-sm text-muted-foreground">{t("app.tagline")}</p>
                {version && <p className="text-xs text-muted-foreground tabular">{t("settings.version", { version })}</p>}
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-3 pb-3">
              <Button variant="outline" size="sm" onClick={() => void openExternal(APP_WEBSITE_URL)}>
                <ExternalLink /> {t("settings.website")}
              </Button>
              <Button variant="outline" size="sm" onClick={() => void openExternal(APP_REPO_URL)}>
                <ExternalLink /> {t("settings.source")}
              </Button>
            </div>
          </Section>
        </div>
      </div>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h2>
      <div className="divide-y rounded-xl border bg-card px-4">{children}</div>
    </section>
  );
}

function Row({ label, description, id, children }: { label: string; description?: string; id?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p id={id} className="text-sm font-medium">
          {label}
        </p>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      {children}
    </div>
  );
}
