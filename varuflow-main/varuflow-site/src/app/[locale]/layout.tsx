import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { hasLocale, NextIntlClientProvider, type Messages } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import { MODULES } from "@/content/modules";
import { SOLUTIONS } from "@/content/solutions";
import { asLocale } from "@/lib/links";
import { SITE_URL } from "@/lib/seo";
import { ConsentGate } from "@/components/site/ConsentGate";
import { Header } from "@/components/site/Header";
import { Alive } from "@/components/motion/Alive";
import { Footer } from "@/components/site/Footer";
import "../globals.css";

// One typeface with some life in it, for titles and text (OFL, licence beside it).
const bricolage = localFont({ src: [{ path: "../../fonts/bricolage.ttf", weight: "400" }, { path: "../../fonts/bricolage-bold.ttf", weight: "700" }], variable: "--font-bricolage", display: "swap" });

export const viewport: Viewport = { themeColor: "#3a45f5" };

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "home" });
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: t("meta.title"), template: "%s · Varuflow" },
    description: t("meta.description"),
  };
}

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  // Only what the parts that run in the browser read; the rest of the copy stays on the server.
  const all = await getMessages();
  const loc = asLocale(locale);
  const clientMessages = {
    nav: all.nav,
    pricingPage: all.pricingPage,
    demo: all.demo,
    consent: all.consent,
    sheet: all.sheet,
    film: all.film,
  } as unknown as Messages;

  return (
    <html lang={locale} className={bricolage.variable}>
      <body>
        <NextIntlClientProvider messages={clientMessages}>
          <Header
            modules={MODULES.map((m) => ({ href: `/modules/${m.slug}`, name: m.name[loc] }))}
            solutions={SOLUTIONS.map((x) => ({ href: `/solutions/${x.slug}`, name: x.eyebrow[loc] }))}
          />
          <main id="content">{children}</main>
          <Footer />
          <ConsentGate />
          <Alive />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
