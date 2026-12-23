"use client";

import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { asLocale, loginUrl, signupUrl } from "@/lib/links";
import { Mark } from "./Mark";

const NAMES: Record<string, string> = { sv: "SV, Svenska", en: "EN, English" };

interface Entry { href: string; name: string }

/** The bar at the top, and the menu: one full page with everything on the site, the same on phone and desktop. */
export function Header({ modules, solutions }: { modules: Entry[]; solutions: Entry[] }) {
  const t = useTranslations("nav");
  const locale = asLocale(useLocale());
  const path = usePathname();
  const menu = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const show = () => { menu.current?.showModal(); setOpen(true); };
  const hide = () => menu.current?.close();
  const languages = (
    <nav aria-label={t("language")} className="languages">
      {routing.locales.map((l) => <Link key={l} href={path} locale={l} hrefLang={l} aria-current={l === locale ? "true" : undefined} onClick={hide}>{l.toUpperCase()}</Link>)}
    </nav>
  );
  const list = (title: string, entries: Entry[]) => (
    <div>
      <p>{title}</p>
      <ul>{entries.map((e) => <li key={e.href}><Link href={e.href} onClick={hide}>{e.name}</Link></li>)}</ul>
    </div>
  );

  return (
    <>
      <a className="skip" href="#content">{t("skip")}</a>
      <header className="top">
        <Link href="/" className="wordmark" aria-label="Varuflow"><Mark />Varuflow</Link>
        <div className="top-links">
          <Link href="/pricing">{t("pricing")}</Link>
          <Link href="/demo">{t("demo")}</Link>
        </div>
        <a className="top-login" href={loginUrl(locale)}>{t("login")}</a>
        <div className="top-languages">{languages}</div>
        {routing.locales.filter((l) => l !== locale).map((l) => (
          <Link key={l} href={path} locale={l} hrefLang={l} lang={l} className="top-other" aria-label={NAMES[l]}>{l.toUpperCase()}</Link>
        ))}
        <a className="button go small top-start" href={signupUrl(locale)}>{t("cta")}</a>
        <button type="button" className="menu-button" aria-haspopup="dialog" aria-expanded={open} onClick={show}>{t("menu")}</button>
      </header>
      <dialog ref={menu} className="menu" aria-label={t("menu")} onClose={() => setOpen(false)}>
        <div className="menu-bar"><Link href="/" className="wordmark" onClick={hide}><Mark />Varuflow</Link>{languages}<button type="button" className="menu-button" onClick={hide}>{t("close")}</button></div>
        <div className="menu-lists">
          <div className="menu-more">
            <Link href="/pricing" onClick={hide}>{t("pricing")}</Link>
            <Link href="/demo" onClick={hide}>{t("demo")}</Link>
            <a href={loginUrl(locale)}>{t("login")}</a>
            <a className="button go" href={signupUrl(locale)}>{t("cta")}</a>
          </div>
          {list(t("modules"), modules)}
          {list(t("solutions"), solutions)}
        </div>
      </dialog>
    </>
  );
}
