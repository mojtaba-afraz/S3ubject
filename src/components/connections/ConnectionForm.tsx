import { useId, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2 } from "lucide-react";
import { useStore } from "@/store";
import { s3, credentials } from "@/lib/s3";
import { PROVIDERS, PROVIDER_ORDER } from "@/lib/constants";
import { friendlyError } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import { RadioGroup } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ProviderBadge } from "@/components/common/icons";
import { ErrorBlock } from "@/components/common/EmptyState";
import type { Connection, ProviderId } from "@/types";

export interface SavedResult {
  connection: Connection;
  bucketCount: number | null;
}

type Errors = Partial<Record<"endpoint" | "region" | "keys" | "plan", string>>;

const PLAN_UNITS = { GB: 1024 ** 3, TB: 1024 ** 4 } as const;
type PlanUnit = keyof typeof PLAN_UNITS;

/** A saved plan size, shown in the unit it reads best in. */
function planFields(bytes: number | undefined): { value: string; unit: PlanUnit } {
  if (!bytes) return { value: "", unit: "GB" };
  const unit: PlanUnit = bytes >= PLAN_UNITS.TB && Number.isInteger(Math.round((bytes / PLAN_UNITS.TB) * 100) / 100) ? "TB" : "GB";
  return { value: String(Math.round((bytes / PLAN_UNITS[unit]) * 100) / 100), unit };
}

/** "100", "1.5", "۱۰۰" or "1,5" → a number; null when it isn't one. */
function parsePlan(text: string): number | null {
  const ascii = text
    .trim()
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[٫,]/g, ".");
  if (!/^\d+(\.\d+)?$/.test(ascii)) return null;
  const n = Number(ascii);
  return n > 0 ? n : null;
}

/**
 * One form for adding and editing a connection. Keys are tested against the
 * server before anything is saved; they go to the system keychain, never to
 * app storage.
 */
export function ConnectionForm({
  existing,
  onSaved,
  onCancel,
  cancelLabel,
}: {
  existing?: Connection;
  onSaved: (result: SavedResult) => void;
  onCancel?: () => void;
  cancelLabel?: string;
}) {
  const { t } = useTranslation();
  const saveConnection = useStore((s) => s.saveConnection);
  const loadBuckets = useStore((s) => s.loadBuckets);
  const uid = useId();

  const [provider, setProvider] = useState<ProviderId>(existing?.provider ?? "aws");
  const [name, setName] = useState(existing?.name ?? "");
  const [endpoint, setEndpoint] = useState(existing?.endpoint ?? "");
  const [region, setRegion] = useState(existing?.region ?? PROVIDERS.aws.defaultRegion);
  const [accessKey, setAccessKey] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [plan, setPlan] = useState(() => planFields(existing?.capacity).value);
  const [planUnit, setPlanUnit] = useState<PlanUnit>(() => planFields(existing?.capacity).unit);
  const [showSecret, setShowSecret] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState<"test" | "save" | null>(null);
  const [testResult, setTestResult] = useState<{ ok: true; count: number } | { ok: false; error: unknown } | null>(null);

  const p = PROVIDERS[provider];
  const editing = !!existing;
  const keysEntered = accessKey.trim() !== "" || secretKey.trim() !== "";

  const pickProvider = (id: ProviderId) => {
    setProvider(id);
    // Swap in the new provider's default region unless the user typed one.
    if (!region || region === PROVIDERS[provider].defaultRegion) setRegion(PROVIDERS[id].defaultRegion);
    setErrors({});
    setTestResult(null);
  };

  /** Typing in a field clears its error and any earlier test result. */
  const edit =
    (set: (v: string) => void, field?: keyof Errors) =>
    (e: { target: { value: string } }) => {
      set(e.target.value);
      if (field && errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
      setTestResult(null);
    };

  const validate = (): Errors => {
    const e: Errors = {};
    if (p.needsEndpoint && !endpoint.trim()) e.endpoint = t("form.endpointRequired");
    else if (endpoint.trim() && !/^https?:\/\/[^\s/]+/i.test(endpoint.trim()))
      e.endpoint = t("form.endpointInvalid", { example: p.endpointExample ?? "https://s3.example.com" });
    if (!region.trim()) e.region = t("form.regionRequired");
    if (!editing || keysEntered) {
      if (!accessKey.trim() || !secretKey.trim()) e.keys = t("form.keysRequired");
    }
    if (plan.trim() && parsePlan(plan) === null) e.plan = t("form.planInvalid");
    return e;
  };

  /** A blocked save or test: move to the first problem, which may be scrolled out of view. */
  const showErrors = (e: Errors) => {
    setErrors(e);
    const first = e.endpoint ? "endpoint" : e.region ? "region" : e.keys ? "ak" : e.plan ? "plan" : null;
    if (!first) return false;
    const el = document.getElementById(`${uid}-${first}`);
    el?.focus();
    el?.scrollIntoView({ block: "center" });
    return true;
  };

  const draft = () => ({
    region: region.trim(),
    endpoint: endpoint.trim().replace(/\/+$/, ""),
    accessKey: accessKey.trim(),
    secretKey: secretKey.trim(),
  });

  const test = async (): Promise<number | null> => {
    if (showErrors(validate())) return null;
    setBusy("test");
    setTestResult(null);
    try {
      const buckets = await s3.testConnection(draft());
      setTestResult({ ok: true, count: buckets.length });
      return buckets.length;
    } catch (error) {
      setTestResult({ ok: false, error });
      return null;
    } finally {
      setBusy(null);
    }
  };

  const save = async (skipTest = false) => {
    if (showErrors(validate())) return;

    let count: number | null = null;
    if (keysEntered && !skipTest) {
      count = await test();
      if (count === null) return;
    }
    setBusy("save");
    try {
      const d = draft();
      const conn: Connection = {
        id: existing?.id ?? crypto.randomUUID(),
        name: name.trim() || p.name,
        provider,
        region: d.region,
        endpoint: d.endpoint,
      };
      const size = parsePlan(plan);
      if (size !== null) conn.capacity = Math.round(size * PLAN_UNITS[planUnit]);
      if (keysEntered) await credentials.save(conn.id, d.accessKey, d.secretKey);
      saveConnection(conn);
      void loadBuckets(conn.id);
      onSaved({ connection: conn, bucketCount: count });
    } catch (error) {
      setTestResult({ ok: false, error });
    } finally {
      setBusy(null);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void save();
  };

  // Keys work but may not list buckets: offer to save anyway. Wrong keys also
  // come back as HTTP 403, so go by the recognised error, not the raw text.
  const deniedOnly = testResult && !testResult.ok && friendlyError(testResult.error).kind === "denied";

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <fieldset>
        <legend className="mb-2 text-sm font-medium">{t("form.provider")}</legend>
        {/* One Tab stop; arrow keys move between providers. */}
        <RadioGroup
          value={provider}
          onValueChange={(v) => pickProvider(v as ProviderId)}
          className="grid-cols-2 gap-1.5 sm:grid-cols-4"
          aria-label={t("form.provider")}
        >
          {PROVIDER_ORDER.map((id) => (
            <RadioGroupPrimitive.Item
              key={id}
              value={id}
              className={cn(
                "flex h-10 items-center gap-2 rounded-lg border px-2.5 text-start text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                provider === id ? "border-ring bg-primary/8 ring-1 ring-ring" : "hover:bg-accent"
              )}
            >
              <ProviderBadge provider={id} />
              <span className="min-w-0 leading-tight">{PROVIDERS[id].name}</span>
            </RadioGroupPrimitive.Item>
          ))}
        </RadioGroup>
      </fieldset>

      <Field id={`${uid}-name`} label={t("form.name")} hint={t("common.optional")}>
        <Input
          id={`${uid}-name`}
          value={name}
          onChange={edit(setName)}
          placeholder={t("form.namePlaceholder", { provider: p.name })}
          autoComplete="off"
        />
      </Field>

      {(p.needsEndpoint || endpoint) && (
        <Field id={`${uid}-endpoint`} label={t("form.endpoint")} error={errors.endpoint} help={t("form.endpointHint")}>
          <Input
            id={`${uid}-endpoint`}
            value={endpoint}
            onChange={edit(setEndpoint, "endpoint")}
            placeholder={p.endpointExample}
            className="font-mono text-xs"
            dir="ltr"
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            aria-invalid={!!errors.endpoint}
            aria-describedby={errors.endpoint ? `${uid}-endpoint-err` : `${uid}-endpoint-help`}
          />
        </Field>
      )}

      <Field id={`${uid}-region`} label={t("form.region")} error={errors.region}>
        <Input
          id={`${uid}-region`}
          value={region}
          onChange={edit(setRegion, "region")}
          placeholder={p.regionExample ?? p.defaultRegion}
          className="font-mono text-xs"
          dir="ltr"
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          aria-invalid={!!errors.region}
          aria-describedby={errors.region ? `${uid}-region-err` : undefined}
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${uid}-ak`} label={t("form.accessKey")}>
          <Input
            id={`${uid}-ak`}
            value={accessKey}
            onChange={edit(setAccessKey, "keys")}
            className="font-mono text-xs"
            dir="ltr"
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            placeholder={editing ? "••••••••" : undefined}
            aria-invalid={!!errors.keys}
            aria-describedby={`${uid}-keys-note`}
          />
        </Field>
        <Field id={`${uid}-sk`} label={t("form.secretKey")}>
          <InputGroup>
            <InputGroupInput
              id={`${uid}-sk`}
              type={showSecret ? "text" : "password"}
              value={secretKey}
              onChange={edit(setSecretKey, "keys")}
              className="font-mono text-xs"
              dir="ltr"
              spellCheck={false}
              autoComplete="off"
              placeholder={editing ? "••••••••" : undefined}
              aria-invalid={!!errors.keys}
              aria-describedby={`${uid}-keys-note`}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                onClick={() => setShowSecret((v) => !v)}
                aria-label={showSecret ? t("form.hideSecret") : t("form.showSecret")}
                aria-pressed={showSecret}
              >
                {showSecret ? <EyeOff /> : <Eye />}
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
        </Field>
      </div>
      <p id={`${uid}-keys-note`} className={cn("-mt-2 flex items-start gap-1.5 text-xs", errors.keys ? "text-destructive" : "text-muted-foreground")}>
        <KeyRound className="mt-px size-3.5 shrink-0" aria-hidden />
        {errors.keys ?? (editing ? t("form.keepKeys") : t("form.keychainNote"))}
      </p>

      <Field
        id={`${uid}-plan`}
        label={t("form.plan")}
        hint={t("common.optional")}
        error={errors.plan}
        help={provider === "minio" || provider === "custom" ? t("form.planHintMinio") : t("form.planHint")}
      >
        <div className="flex gap-2">
          <Input
            id={`${uid}-plan`}
            value={plan}
            onChange={edit(setPlan, "plan")}
            inputMode="decimal"
            placeholder="100"
            className="w-32 tabular"
            dir="ltr"
            autoComplete="off"
            aria-invalid={!!errors.plan}
            aria-describedby={errors.plan ? `${uid}-plan-err` : `${uid}-plan-help`}
          />
          <Select value={planUnit} onValueChange={(v) => setPlanUnit(v as PlanUnit)}>
            <SelectTrigger className="w-20" aria-label={t("form.planUnit")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(PLAN_UNITS) as PlanUnit[]).map((u) => (
                <SelectItem key={u} value={u}>
                  {u}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </Field>

      <div aria-live="polite">
        {testResult?.ok && (
          <p className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/8 p-3 text-sm">
            <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden />
            {t("form.testOk", { count: testResult.count })}
          </p>
        )}
        {testResult && !testResult.ok && (
          <ErrorBlock error={testResult.error} compact />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t pt-4">
        <Button type="button" variant="ghost" onClick={() => void test()} disabled={!!busy || (editing && !keysEntered)}>
          {busy === "test" && <Loader2 className="animate-spin" />}
          {busy === "test" ? t("form.testing") : t("form.test")}
        </Button>
        {editing && !keysEntered && <span className="text-xs text-muted-foreground">{t("form.testNeedsKeys")}</span>}
        {deniedOnly && (
          <Button type="button" variant="link" size="sm" onClick={() => void save(true)} disabled={!!busy}>
            {t("form.saveAnyway")}
          </Button>
        )}
        <div className="ms-auto flex gap-2">
          {onCancel && (
            <Button type="button" variant="outline" onClick={onCancel} disabled={busy === "save"}>
              {cancelLabel ?? t("common.cancel")}
            </Button>
          )}
          <Button type="submit" disabled={!!busy}>
            {busy === "save" && <Loader2 className="animate-spin" />}
            {busy === "save" ? t("form.saving") : t("form.save")}
          </Button>
        </div>
      </div>
    </form>
  );
}

function Field({
  id,
  label,
  hint,
  help,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  help?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {label}
        {hint && <span className="font-normal text-muted-foreground">({hint})</span>}
      </Label>
      {children}
      {error ? (
        <p id={`${id}-err`} className="text-xs text-destructive">
          {error}
        </p>
      ) : (
        help && (
          <p id={`${id}-help`} className="text-xs text-muted-foreground">
            {help}
          </p>
        )
      )}
    </div>
  );
}
