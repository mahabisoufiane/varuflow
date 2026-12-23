import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LegalText } from "@/components/site/LegalText";
import { COMPANY } from "@/content/company";
import { LEGAL } from "@/content/legal";
import { asLocale } from "@/lib/links";
import { pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "legal" });
  return {
    ...pageMetadata({ locale, path: "/legal/privacy", title: t("privacyTitle"), description: LEGAL.privacy.lead[asLocale(locale)] }),
    // Drafts stay out of search engines.
    ...(COMPANY?.approved ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <LegalText page="privacy" locale={asLocale(locale)} />;
}
