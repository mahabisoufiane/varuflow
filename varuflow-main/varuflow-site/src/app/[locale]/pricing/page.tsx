import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PricingTiers } from "@/components/site/PricingTiers";
import { Words } from "@/components/motion/Words";
import { EndBand } from "@/components/site/EndBand";
import { StartButton } from "@/components/ui/Button";
import { MODULES } from "@/content/modules";
import { tierIncludesModule } from "@/lib/plan-modules";
import { TIERS, type Tier, type TierId } from "@/lib/pricing";
import { JsonLd } from "@/components/site/JsonLd";
import { asLocale, type AppLocale } from "@/lib/links";
import { pageMetadata, SITE_URL } from "@/lib/seo";


function fmtCount(n: number, loc: AppLocale): string {
  return new Intl.NumberFormat(loc === "sv" ? "sv-SE" : "en-IE").format(n);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "pricingPage" });
  return pageMetadata({
    locale,
    path: "/pricing",
    title: t("title"),
    description: t("sub"),
  });
}

export default async function PricingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("pricingPage");
  const home = await getTranslations("home");
  const loc = asLocale(locale);

  // A limit cell: real number from lib/pricing.ts, or the "Unlimited" word —
  // never a bare checkmark for unlimited (per spec).
  const limitCell = (n: number | null) =>
    n == null ? t("table.unlimited") : fmtCount(n, loc);

  const included = (yes: boolean) => <span className={yes ? "yes" : "no"}>{t(yes ? "table.included" : "table.notIncluded")}</span>;

  const LIMIT_ROWS: { key: string; value: (tier: Tier) => string }[] = [
    { key: "products", value: (x) => limitCell(x.limits.maxProducts) },
    { key: "seats", value: (x) => limitCell(x.limits.maxSeats) },
    { key: "invoices", value: (x) => limitCell(x.limits.maxInvoicesPerMonth) },
    { key: "customers", value: (x) => limitCell(x.limits.maxCustomers) },
  ];

  const FLAG_ROWS = [
    "fortnoxIntegration",
    "mobileApp",
    "advancedAnalytics",
    "prioritySupport",
    "apiAccess",
    "customIntegrations",
  ] as const;

  const rows = (label: string, list: { name: string; repeated?: boolean; cell: (tier: Tier) => React.ReactNode }[]) => (
    <tbody role="rowgroup">
      <tr role="row"><th role="columnheader" colSpan={4} scope="colgroup">{label}</th></tr>
      {list.map(({ name, repeated, cell }) => (
        <tr key={name} role="row" className={repeated ? "repeated" : undefined}><th role="rowheader" scope="row">{name}</th>{TIERS.map((tier) => <td role="cell" key={tier.id}>{cell(tier)}</td>)}</tr>
      ))}
    </tbody>
  );

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Product",
          name: "Varuflow",
          description: t("sub"),
          url: `${SITE_URL}/${locale}/pricing`,
          offers: TIERS.map((tier) => ({
            "@type": "Offer",
            name: t(`tierNames.${tier.id}`),
            price: loc === "sv" ? tier.monthly.sek : tier.monthly.eur,
            priceCurrency: loc === "sv" ? "SEK" : "EUR",
            url: `${SITE_URL}/${locale}/pricing`,
          })),
        }}
      />
      <section className="section plain">
        <div className="head">
          <h1 className="giant"><Words>{t("title")}</Words></h1>
          <p className="lead">{t("sub")}</p>
        </div>
        <PricingTiers locale={loc} />
        <p className="fine">{t("trialNote")}</p>
      </section>

      {/* Every value comes from lib/pricing.ts, content/modules and lib/plan-modules. */}
      <section className="section compare">
        <p className="lead">{t("allModulesNote")}</p>
        <div className="scroll" tabIndex={0} role="region" aria-label={t("table.feature")}>
          <table role="table">
            <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">{t("table.feature")}</th>{TIERS.map((tier) => <th role="columnheader" key={tier.id} scope="col">{t(`tierNames.${tier.id}`)}</th>)}</tr></thead>
            {rows(t("table.usage"), LIMIT_ROWS.map(({ key, value }) => ({ name: t(`table.${key}`), repeated: key !== "customers", cell: value })))}
            {rows(t("table.modules"), MODULES.map((m) => ({ name: m.name[loc], cell: (tier) => included(tierIncludesModule(tier.id as TierId, m.gate)) })))}
            {rows(t("table.platform"), FLAG_ROWS.map((flag) => ({ name: t(`table.${flag}`), cell: (tier) => (flag === "mobileApp" && tier.flags.mobileApp ? t("table.coming") : included(tier.flags[flag])) })))}
          </table>
        </div>
      </section>

      <section className="section faq tinted">
        <h2 className="large"><Words>{t("faq.title")}</Words></h2>
        <div>
          {([1, 2, 3, 4, 5] as const).map((i) => (
            <details key={i}><summary>{t(`faq.q${i}`)}</summary><p>{t(`faq.a${i}`)}</p></details>
          ))}
        </div>
      </section>

      <EndBand title={home("finalCta.h")} text={home("finalCta.sub")}><StartButton locale={loc} label={t("cta")} /></EndBand>
    </>
  );
}
