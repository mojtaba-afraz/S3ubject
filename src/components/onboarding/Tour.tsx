import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { useStore } from "@/store";
import { modKey } from "@/lib/platform";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";

const STEPS = [
  { target: "sidebar", title: "tour.sidebarTitle", body: "tour.sidebarBody" },
  { target: "toolbar", title: "tour.toolbarTitle", body: "tour.toolbarBody" },
  { target: "explorer", title: "tour.explorerTitle", body: "tour.explorerBody" },
  { target: null, title: "tour.paletteTitle", body: "tour.paletteBody" },
] as const;

const CARD_W = 300;

/** A four-step tour of the real interface. Esc or "Skip" ends it. */
export function Tour() {
  const { t } = useTranslation();
  const step = useStore((s) => s.tourStep);
  const set = useStore((s) => s.set);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const current = step == null ? null : STEPS[step];
  const last = step === STEPS.length - 1;
  const end = () => set({ tourStep: null });
  const next = () => (last ? end() : set({ tourStep: (step ?? 0) + 1 }));

  useLayoutEffect(() => {
    if (!current?.target) return setRect(null);
    const measure = () => setRect(document.querySelector(`[data-tour="${current.target}"]`)?.getBoundingClientRect() ?? null);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [current?.target]);

  useEffect(() => {
    if (step == null) return;
    nextRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") end();
      // A modal card: Tab stays on its buttons instead of reaching the dimmed app.
      if (e.key === "Tab" && cardRef.current) {
        const buttons = [...cardRef.current.querySelectorAll<HTMLElement>("button:not([disabled])")];
        if (buttons.length === 0) return;
        const i = buttons.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        const to = i < 0 ? 0 : (i + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length;
        buttons[to].focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  if (!current) return null;

  // Place the card beside the target, inside the window.
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let left = vw / 2 - CARD_W / 2;
  let top = vh / 2 - 90;
  if (rect) {
    // Beside the target on its inline-end side (right in LTR, left in RTL).
    const rtl = document.dir === "rtl";
    const roomEnd = rtl ? rect.left : vw - rect.right;
    if (rect.width < vw / 2 && roomEnd > CARD_W + 24) {
      left = rtl ? rect.left - 16 - CARD_W : rect.right + 16;
      top = Math.min(Math.max(rect.top + 24, 16), vh - 220);
    } else {
      left = Math.min(Math.max(rect.left + 24, 16), vw - CARD_W - 16);
      top = rect.bottom + 12 > vh - 200 ? Math.max(16, rect.top + 40) : rect.bottom + 12;
    }
  }

  return (
    // A click anywhere outside the card ends the tour.
    <div className="fixed inset-0 z-50" onClick={end}>
      {/* Dim everything except the target. */}
      <div
        aria-hidden
        className="pointer-events-none absolute rounded-lg ring-2 ring-ring transition-all duration-200"
        style={
          rect
            ? {
                left: rect.left + 2,
                top: rect.top + 2,
                width: rect.width - 4,
                height: rect.height - 4,
                boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.45)",
              }
            : { inset: 0, boxShadow: "inset 0 0 0 9999px rgb(0 0 0 / 0.45)" }
        }
      />
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        // Lets the global shortcuts see that a dialog is open and wait.
        data-state="open"
        onClick={(e) => e.stopPropagation()}
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        className="absolute rounded-xl border bg-dialog p-4 text-popover-foreground shadow-2xl"
        style={{ left, top, width: CARD_W }}
      >
        <p className="mb-1 text-xs text-muted-foreground tabular">{t("tour.step", { current: (step ?? 0) + 1, total: STEPS.length })}</p>
        <h2 id="tour-title" className="font-semibold">
          {t(current.title)}
        </h2>
        <p id="tour-body" className="mt-1 text-sm text-muted-foreground">
          <Trans i18nKey={current.body} values={{ mod: modKey }} components={{ k: <Kbd /> }} />
        </p>
        <div className="mt-4 flex items-center justify-between">
          <Button variant="ghost" size="sm" onClick={end}>
            {t("tour.skip")}
          </Button>
          <Button size="sm" ref={nextRef} onClick={next}>
            {last ? t("tour.finish") : t("tour.next")}
          </Button>
        </div>
      </div>
    </div>
  );
}
