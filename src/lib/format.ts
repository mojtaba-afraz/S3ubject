import i18n from "@/i18n";

const UNITS = ["byte", "kilobyte", "megabyte", "gigabyte", "terabyte", "petabyte"] as const;

/**
 * Wraps a value in Unicode isolates (FSI…PDI) so "700 MB" stays in its own
 * reading order inside a right-to-left sentence, and the other way round.
 */
export const isolate = (s: string) => `\u2068${s}\u2069`;

/** "1.2 MB" in the active language, using binary (1024) steps. */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null) return "—";
  return isolate(rawBytes(bytes));
}

function rawBytes(bytes: number): string {
  const i = bytes <= 0 ? 0 : Math.min(UNITS.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  if (i === 0) return `${formatNumber(Math.max(0, bytes))} B`;
  const value = bytes / 1024 ** i;
  return new Intl.NumberFormat(i18n.language, {
    style: "unit",
    unit: UNITS[i],
    unitDisplay: "short",
    maximumFractionDigits: i === 0 || value >= 10 ? 0 : 1,
  }).format(value);
}

/** A plain count with the active language's digits and separators. */
export function formatNumber(n: number): string {
  return new Intl.NumberFormat(i18n.language).format(n);
}

/** "Mar 4, 2026" (or "Mar 4, 14:05" for today) in the active language. */
export function formatDate(ms: number | null | undefined): string {
  if (ms == null || Number.isNaN(ms)) return "—";
  const date = new Date(ms);
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  return new Intl.DateTimeFormat(
    i18n.language,
    sameDay ? { hour: "2-digit", minute: "2-digit" } : { year: "numeric", month: "short", day: "numeric" }
  ).format(date);
}

/** Full date and time, for tooltips and the details panel. */
export function formatDateTime(ms: number | null | undefined): string {
  if (ms == null || Number.isNaN(ms)) return "—";
  return new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }).format(new Date(ms));
}

/** Parses the timestamps the Rust side sends (RFC 3339 / AWS DateTime). */
export function parseTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

/** "5 minutes ago" in the active language. */
export function formatAgo(ms: number): string {
  const rtf = new Intl.RelativeTimeFormat(i18n.language, { numeric: "auto" });
  const s = Math.round((ms - Date.now()) / 1000);
  const steps: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ["second", 60],
    ["minute", 60],
    ["hour", 24],
    ["day", 30],
    ["month", 12],
  ];
  let v = s;
  for (const [unit, size] of steps) {
    if (Math.abs(v) < size) return unit === "second" ? rtf.format(0, "second") : rtf.format(v, unit);
    v = Math.round(v / size);
  }
  return rtf.format(v, "year");
}

/** A share as "42%" ("<1%" for a sliver) in the active language. */
export function formatShare(part: number, total: number): string {
  if (total <= 0) return "—";
  const r = part / total;
  if (r > 0 && r < 0.01) return `<${new Intl.NumberFormat(i18n.language, { style: "percent" }).format(0.01)}`;
  return new Intl.NumberFormat(i18n.language, { style: "percent", maximumFractionDigits: 0 }).format(r);
}

/** "45 s", "3 min", "1 h 5 min" in the active language. */
export function formatDuration(seconds: number): string {
  const unit = (value: number, u: "second" | "minute" | "hour") =>
    new Intl.NumberFormat(i18n.language, { style: "unit", unit: u, unitDisplay: "short" }).format(value);
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return isolate(unit(s, "second"));
  const m = Math.round(s / 60);
  if (m < 60) return isolate(unit(m, "minute"));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return isolate(rest ? `${unit(h, "hour")} ${unit(rest, "minute")}` : unit(h, "hour"));
}
