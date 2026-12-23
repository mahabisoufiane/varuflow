import { useTranslations } from "next-intl";
import { StartButton } from "@/components/ui/Button";
import { money, type AppLocale } from "@/lib/links";
import { TIERS, type Tier } from "@/lib/pricing";

/** The printed price list. A column per plan on a wide screen, a block per plan on a phone.
 *  Every figure comes from lib/pricing.ts. */
export function PriceList({ locale, yearly = false, level: Name = "h2" }: { locale: AppLocale; yearly?: boolean; level?: "h2" | "h3" }) {
  const t = useTranslations("pricingPage");
  const count = (n: number | null) => (n == null ? t("table.unlimited") : new Intl.NumberFormat(locale === "sv" ? "sv-SE" : "en-IE").format(n));
  const has = (yes: boolean) => t(yes ? "table.included" : "table.notIncluded");
  const rows: [string, (tier: Tier) => string][] = [
    ["products", (x) => count(x.limits.maxProducts)],
    ["seats", (x) => count(x.limits.maxSeats)],
    ["invoices", (x) => count(x.limits.maxInvoicesPerMonth)],
    ["fortnoxIntegration", (x) => has(x.flags.fortnoxIntegration)],
    ["mobileApp", (x) => has(x.flags.mobileApp)],
    ["apiAccess", (x) => has(x.flags.apiAccess)],
  ];
  return (
    <div className="plans">
      <div className="plan-labels" aria-hidden="true">
        <span /><span>{t("table.price")}</span><span />
        {rows.map(([key]) => <span key={key}>{t(`table.${key}`)}</span>)}
      </div>
      {TIERS.map((tier) => (
        <article key={tier.id} className="plan" data-plan={tier.id}>
          <div className="plan-top"><Stack key={String(yearly)} count={[1, 3, 6][TIERS.indexOf(tier)] ?? 6} /><Name>{t(`tierNames.${tier.id}`)}</Name></div>
          <p className="plan-price" aria-live="polite"><b key={String(yearly)} data-roll={yearly ? "down" : undefined}>{money(yearly ? tier.yearlyPerMonth : tier.monthly, locale)}</b> {t("perMonth")}</p>
          <p className="plan-note">{yearly ? <>{t("billing.billedYearly")}. {t("billing.annualTotal", { price: money(tier.annual, locale) })}.</> : t("billing.billedMonthly")}</p>
          <dl>{rows.map(([key, value]) => <div key={key}><dt>{t(`table.${key}`)}</dt><dd>{value(tier)}</dd></div>)}</dl>
          <StartButton locale={locale} label={t("cta")} plan={tier.id} />
        </article>
      ))}
    </div>
  );
}

/** A bigger plan, a bigger pile. The cartons land when the list is seen and again when the period changes. */
function Stack({ count }: { count: number }) {
  const places = [[62, 0], [18, 0], [106, 0], [40, 1], [84, 1], [62, 2]], colours = ["#ffc933", "#ff6a45", "#cbbcff", "#a3ecd0", "#ffc0d8", "#ffc933"];
  return (
    <svg className="stack" viewBox="0 0 168 112" aria-hidden="true">
      {places.slice(0, count).map(([x, floor], i) => (
        <g key={i} style={{ "--i": [0, 1, 2, 3, 4, 5][i] } as React.CSSProperties}><path d={`M${x} ${74 - floor * 34}h42v34h-42z`} fill={colours[i]} /><path d={`M${x + 29} ${74 - floor * 34}h13v34h-13z`} fill="#12153a" opacity=".16" /><path d={`M${x + 17} ${74 - floor * 34}h8v12h-8z`} fill="#fff" opacity=".7" /></g>
      ))}
      <path d="M8 108h152v4H8z" fill="#12153a" />
    </svg>
  );
}
