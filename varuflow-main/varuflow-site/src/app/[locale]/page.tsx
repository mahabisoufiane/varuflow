import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BookDemoButton } from "@/components/site/BookDemoButton";
import { Words } from "@/components/motion/Words";
import { Belt } from "@/components/motion/Belt";
import { EndBand } from "@/components/site/EndBand";
import { JsonLd } from "@/components/site/JsonLd";
import { Desk } from "@/components/site/Desk";
import { Ledger } from "@/components/site/Ledger";
import { PriceList } from "@/components/site/PriceList";
import { SampleSheet } from "@/components/site/SampleSheet";
import { ProductFilm } from "@/components/film/ProductFilm";
import { StartButton } from "@/components/ui/Button";
import { MODULES } from "@/content/modules";
import { SOLUTIONS } from "@/content/solutions";
import { Link } from "@/i18n/navigation";
import { asLocale, money } from "@/lib/links";
import { TIERS } from "@/lib/pricing";
import { pageMetadata, SITE_URL } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "home" });
  return pageMetadata({
    locale,
    path: "",
    title: t("meta.title"),
    description: t("meta.description"),
  });
}

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("home");
  const loc = asLocale(locale);

  const currency = loc === "sv" ? "SEK" : "EUR";
  const prices = TIERS.map((x) => (loc === "sv" ? x.monthly.sek : x.monthly.eur));
  const start = <StartButton locale={loc} label={t("hero.ctaPrimary")} />;
  const demo = <BookDemoButton label={t("hero.ctaSecondary")} />;

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Organization",
          name: "Varuflow",
          url: SITE_URL,
        }}
      />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "SoftwareApplication",
          name: "Varuflow",
          applicationCategory: "BusinessApplication",
          operatingSystem: "Web",
          offers: {
            "@type": "AggregateOffer",
            priceCurrency: currency,
            lowPrice: Math.min(...prices),
            highPrice: Math.max(...prices),
            offerCount: TIERS.length,
          },
        }}
      />
      {/* The words stand in the empty part of the film. */}
      <section className="opening stage">
        <div className="marquee">
          <h1 className="title"><Words>{t("hero.h1")}</Words></h1>
          <div className="marquee-say">
            <p className="lead">{t("hero.sub")}</p>
            <div className="buttons">{start}{demo}</div>
            <p className="fine">{t("hero.trialNote", { price: money(TIERS[0].monthly, loc) })}</p>
          </div>
        </div>
        <ProductFilm />
      </section>

      {/* The same order as paper: the visitor turns it into its invoice. */}
      <section className="split try">
        <div className="say">
          <h2 className="large"><Words>{t("sheet.title")}</Words></h2>
          <p className="lead">{t("sheet.sub")}</p>
        </div>
        <Desk><SampleSheet /></Desk>
      </section>

      <section className="section">
        <div className="head">
          <h2 className="large"><Words>{t("pricing.title")}</Words></h2>
          <p className="lead">{t("pricing.sub")}</p>
        </div>
        <PriceList locale={loc} level="h3" />
        <p><Link href="/pricing" className="more">{t("pricing.cta")}</Link></p>
      </section>

      <Belt />

      <section className="section tinted">
        <div className="head">
          <h2 className="large"><Words>{t("modules.title")}</Words></h2>
          <p className="lead">{t("modules.sub")}</p>
        </div>
        <Ledger entries={MODULES.map((m) => ({ href: `/modules/${m.slug}`, title: m.name[loc], text: m.description[loc], scene: m.slug }))} />
      </section>

      <section className="section">
        <div className="head">
          <h2 className="large"><Words>{t("verticals.title")}</Words></h2>
          <p className="lead">{t("verticals.sub")}</p>
        </div>
        <Ledger entries={SOLUTIONS.map((x) => ({ href: `/solutions/${x.slug}`, title: x.eyebrow[loc], text: x.headline[loc], world: x.slug }))} />
      </section>

      <EndBand title={t("finalCta.h")} text={t("finalCta.sub")}>{start}{demo}</EndBand>
    </>
  );
}
