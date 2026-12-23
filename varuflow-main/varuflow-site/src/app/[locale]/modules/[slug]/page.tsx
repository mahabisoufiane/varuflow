import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Words } from "@/components/motion/Words";
import { EndBand } from "@/components/site/EndBand";
import { JsonLd } from "@/components/site/JsonLd";
import { ModuleScene } from "@/components/film/ModuleScene";
import { StartButton } from "@/components/ui/Button";
import { BookDemoButton } from "@/components/site/BookDemoButton";
import { Desk } from "@/components/site/Desk";
import { Ledger } from "@/components/site/Ledger";
import { MODULES } from "@/content/modules";
import { asLocale } from "@/lib/links";
import { pageMetadata, SITE_URL } from "@/lib/seo";

type Params = Promise<{ locale: string; slug: string }>;

export function generateStaticParams() {
  // Slugs only — the [locale] layout's generateStaticParams provides the
  // locales, and Next multiplies the two segments (6 slugs × 2 locales).
  return MODULES.map((m) => ({ slug: m.slug }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug } = await params;
  const m = MODULES.find((x) => x.slug === slug);
  if (!m) return {};
  const loc = asLocale(locale);
  return pageMetadata({
    locale,
    path: `/modules/${slug}`,
    title: m.name[loc],
    description: m.description[loc],
  });
}

export default async function ModulePage({ params }: { params: Params }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const m = MODULES.find((x) => x.slug === slug);
  if (!m) notFound();
  const t = await getTranslations("moduleTemplate");
  const loc = asLocale(locale);
  const nav = await getTranslations("nav");

  const related = m.related
    .map((r) => MODULES.find((x) => x.slug === r))
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const crumbs = [
    { name: loc === "sv" ? "Hem" : "Home", path: "" },
    { name: m.name[loc], path: `/modules/${m.slug}` },
  ];

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: crumbs.map((c, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: c.name,
            item: `${SITE_URL}/${locale}${c.path}`,
          })),
        }}
      />
      <section className="split opening" data-world={m.slug}>
        <div className="say">
          <h1 className="giant"><Words>{m.name[loc]}</Words></h1>
          <p className="lead">{m.valueProp[loc]}</p>
          <div className="buttons"><StartButton locale={loc} label={t("cta")} /><BookDemoButton label={nav("demo")} /></div>
          <ModuleScene name={m.slug} large />
        </div>
        <Desk>
          <div className="paper does">
            <h2 className="paper-title">{t("capabilities")}</h2>
            {m.capabilities.map((cap) => (
              <article key={cap.title.en}>
                <h3>{cap.title[loc]}</h3>
                <p>{cap.description[loc]}</p>
              </article>
            ))}
          </div>
        </Desk>
      </section>

      <section className="section">
        <h2 className="large"><Words>{t("worksWith")}</Words></h2>
        <Ledger entries={related.map((r) => ({ href: `/modules/${r.slug}`, title: r.name[loc], text: r.description[loc], scene: r.slug }))} />
      </section>

      <EndBand title={t("ctaTitle", { module: m.name[loc] })} text={t("ctaSub")}>
        <StartButton locale={loc} label={t("cta")} />
        <BookDemoButton label={nav("demo")} />
      </EndBand>
    </>
  );
}
