import { useTranslations } from "next-intl";
import { Words } from "@/components/motion/Words";
import { COMPANY, LEGAL_DATE } from "@/content/company";
import { LEGAL, type LegalPage } from "@/content/legal";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/lib/links";

/** One legal page. While the company details are missing or not approved, it says so at the top. */
export function LegalText({ page, locale }: { page: LegalPage; locale: AppLocale }) {
  const t = useTranslations("legal");
  const { lead, sections } = LEGAL[page];
  return (
    <section className="section plain legal">
      <div className="head">
        <h1 className="giant"><Words>{t(`${page}Title`)}</Words></h1>
        <p className="lead">{lead[locale]}</p>
        <p className="legal-date">{t("updated", { date: LEGAL_DATE })}</p>
      </div>
      {!COMPANY?.approved && <p className="legal-state">{t("draft")}</p>}
      <div className="legal-text">
        {sections.map((s) => (
          <div key={s.title.en}>
            <h2>{s.title[locale]}</h2>
            {s.body?.map((x) => <p key={x.en}>{x[locale]}</p>)}
            {s.list && <ul>{s.list.map((x) => <li key={x.en}>{x[locale]}</li>)}</ul>}
            {s.table && <dl>{s.table.map(([a, b]) => <div key={a.en}><dt>{a[locale]}</dt><dd>{b[locale]}</dd></div>)}</dl>}
            {s.after?.map((x) => <p key={x.en}>{x[locale]}</p>)}
            {s.ask && <p><Link href="/demo">{t("ask")}</Link></p>}
          </div>
        ))}
        {COMPANY && <p>{COMPANY.name}, {COMPANY.number}<br />{COMPANY.address}<br /><a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a></p>}
      </div>
    </section>
  );
}
