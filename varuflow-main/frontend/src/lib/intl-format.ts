// File: src/lib/intl-format.ts
// Purpose: one place that maps the app locale (sv/en/no/da/ar) to the BCP-47
// tag used by Intl and toLocale*. Pure functions, no React: components get the
// tag from useIntlLocale().

const INTL_TAGS: Record<string, string> = {
  sv: "sv-SE",
  en: "en-GB",
  no: "nb-NO",
  da: "da-DK",
  ar: "ar",
};

export function intlLocale(locale: string): string {
  return INTL_TAGS[locale] ?? locale;
}

/** Whole numbers, grouped the way the locale does it. */
export function formatWhole(n: number, tag: string): string {
  return n.toLocaleString(tag, { minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

/** `value` is already a percentage: 12.3 → "12.3%" (en-GB), "12,3 %" (sv-SE). */
export function formatPercent(value: number, tag: string, digits?: number): string {
  return (value / 100).toLocaleString(tag, {
    style: "percent",
    minimumFractionDigits: digits ?? 0,
    maximumFractionDigits: digits ?? 2,
  });
}

/** A date-only string ("2026-01-05") is a calendar day, so it is read as a local
 *  date: new Date("2026-01-05") is UTC midnight, the day before in the Americas. */
export function parseDay(iso: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(iso);
}

/** Formats an API date or timestamp; text that is not a date comes back as it is. */
export function formatDay(iso: string, tag: string, options?: Intl.DateTimeFormatOptions): string {
  const d = parseDay(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(tag, options);
}

/** "January 2026" for one whole month, otherwise "1 Jan 2026 – 31 Mar 2026". */
export function formatPeriod(fromIso: string, toIso: string, tag: string): string {
  const from = parseDay(fromIso);
  const to = parseDay(toIso);
  const lastDay = new Date(to.getFullYear(), to.getMonth() + 1, 0).getDate();
  if (
    from.getDate() === 1 && to.getDate() === lastDay &&
    from.getFullYear() === to.getFullYear() && from.getMonth() === to.getMonth()
  ) {
    return from.toLocaleDateString(tag, { month: "long", year: "numeric" });
  }
  const options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
  return `${formatDay(fromIso, tag, options)} – ${formatDay(toIso, tag, options)}`;
}

/** Splits an age into a number and the app.common.time* key that labels it. */
export function timeAgoParts(iso: string, now = Date.now()): {
  key: "app.common.timeSeconds" | "app.common.timeMinutes" | "app.common.timeHours" | "app.common.timeDays";
  n: number;
} {
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (s < 60) return { key: "app.common.timeSeconds", n: Math.floor(s) };
  if (s < 3600) return { key: "app.common.timeMinutes", n: Math.floor(s / 60) };
  if (s < 86_400) return { key: "app.common.timeHours", n: Math.floor(s / 3600) };
  return { key: "app.common.timeDays", n: Math.floor(s / 86_400) };
}
