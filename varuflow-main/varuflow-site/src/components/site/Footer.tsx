import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Belt } from "@/components/motion/Belt";
import { MODULES } from "@/content/modules";
import { SOLUTIONS } from "@/content/solutions";
import { asLocale } from "@/lib/links";

export function Footer() {
  const t = useTranslations("footer");
  const nav = useTranslations("nav");
  const legal = useTranslations("legal");
  const locale = asLocale(useLocale());
  return (
    <>
    <Belt />
    <footer className="foot">
      <div className="foot-lists">
        <p className="foot-line">{t("tagline")}</p>
        <ul aria-label={nav("modules")}>{MODULES.map((m) => <li key={m.slug}><Link href={`/modules/${m.slug}`}>{m.name[locale]}</Link></li>)}</ul>
        <ul aria-label={nav("solutions")}>{SOLUTIONS.map((s) => <li key={s.slug}><Link href={`/solutions/${s.slug}`}>{s.eyebrow[locale]}</Link></li>)}</ul>
        <ul>
          <li><Link href="/pricing">{nav("pricing")}</Link></li>
          <li><Link href="/demo">{nav("demo")}</Link></li>
          <li><Link href="/legal/privacy">{legal("privacyTitle")}</Link></li>
          <li><Link href="/legal/terms">{legal("termsTitle")}</Link></li>
          <li><Link href="/legal/cookies">{legal("cookiesTitle")}</Link></li>
        </ul>
      </div>
      <p className="foot-small">© {new Date().getFullYear()} Varuflow. {t("copyright")}</p>
    </footer>
    </>
  );
}
