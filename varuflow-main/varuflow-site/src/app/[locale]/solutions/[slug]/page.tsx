import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { BookDemoButton } from "@/components/site/BookDemoButton";
import { Words } from "@/components/motion/Words";
import { EndBand } from "@/components/site/EndBand";
import { JsonLd } from "@/components/site/JsonLd";
import { StartButton } from "@/components/ui/Button";
import { ModuleScene } from "@/components/film/ModuleScene";
import { ProductFilm } from "@/components/film/ProductFilm";
import { MODULES } from "@/content/modules";
import { SOLUTIONS } from "@/content/solutions";
import { Link } from "@/i18n/navigation";
import { asLocale } from "@/lib/links";
import { pageMetadata, SITE_URL } from "@/lib/seo";

/** Wholesalers see the film; the others the screen they would use most. */
const SCREEN: Record<string, string> = { retail: "inventory", restaurants: "ai" };

type Params = Promise<{ locale: string; slug: string }>;

export function generateStaticParams() {
  // Slugs only — locales come from the [locale] layout (3 slugs × 2 locales).
  return SOLUTIONS.map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug } = await params;
  const s = SOLUTIONS.find((x) => x.slug === slug);
  if (!s) return {};
  const loc = asLocale(locale);
  // Title <60 / description <155: eyebrow is short; subheadlines exceed
  // 155, so meta description uses "eyebrow — headline" instead.
  return pageMetadata({
    locale,
    path: `/solutions/${slug}`,
    title: s.eyebrow[loc],
    description: `${s.eyebrow[loc]} — ${s.headline[loc]}`,
  });
}

export default async function SolutionPage({ params }: { params: Params }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const s = SOLUTIONS.find((x) => x.slug === slug);
  if (!s) notFound();
  const t = await getTranslations("solutionTemplate");
  const loc = asLocale(locale);

  const crumbs = [
    { name: loc === "sv" ? "Hem" : "Home", path: "" },
    { name: s.eyebrow[loc], path: `/solutions/${s.slug}` },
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
      {SCREEN[s.slug] ? (
        <section className="split opening screen" data-world={s.slug}>
          <div className="say">
            <h1 className="giant"><Words>{s.headline[loc]}</Words></h1>
            <p className="lead">{s.subheadline[loc]}</p>
            <div className="buttons"><StartButton locale={loc} label={t("cta")} /><BookDemoButton label={t("ctaSecondary")} /></div>
          </div>
          <div className="show"><ModuleScene name={SCREEN[s.slug]} large /></div>
        </section>
      ) : (
        <section className="opening stage">
          <div className="marquee">
            <h1 className="title long"><Words>{s.headline[loc]}</Words></h1>
            <div className="marquee-say">
              <p className="lead">{s.subheadline[loc]}</p>
              <div className="buttons"><StartButton locale={loc} label={t("cta")} /><BookDemoButton label={t("ctaSecondary")} /></div>
            </div>
          </div>
          <ProductFilm />
        </section>
      )}

      {/* The problem on the left, what answers it on the right. */}
      <section className="section pains">
        <h2 className="large"><Words>{t("painsTitle")}</Words></h2>
        {s.painPoints.map((p) => {
          const mod = MODULES.find((m) => m.slug === p.moduleSlug);
          return (
            <article key={p.pain.en}>
              <div><h3>{p.pain[loc]}</h3><p>{p.detail[loc]}</p></div>
              <div>
                <p>{p.solution[loc]}</p>
                {mod && <Link href={`/modules/${mod.slug}`} className="more">{mod.name[loc]}</Link>}
              </div>
            </article>
          );
        })}
        <p className="fine">{s.compliance[loc]}</p>
      </section>

      {/* No invented customers: an honest invitation to be among the first. */}
      <EndBand title={t("firstCustomer", { vertical: t(`verticalNames.${s.slug}`) })} text={t("firstCustomerSub")}>
        <StartButton locale={loc} label={t("cta")} />
        <BookDemoButton label={t("ctaSecondary")} />
      </EndBand>
    </>
  );
}
