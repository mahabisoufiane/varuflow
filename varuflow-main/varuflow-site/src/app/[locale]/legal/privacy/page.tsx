import { Words } from "@/components/motion/Words";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "legal" });
  return {
    ...pageMetadata({
      locale,
      path: "/legal/privacy",
      title: t("privacyTitle"),
      description: t("underReview"),
    }),
    // Placeholder copy — keep out of the index until legal review lands.
    robots: { index: false, follow: true },
  };
}

export default async function LegalPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("legal");

  return (
    <section className="section plain legal">
      <div className="head">
        <h1 className="giant"><Words>{t("privacyTitle")}</Words></h1>
        <p className="lead">{t("underReview")}</p>
        <Link href="/" className="more">{t("backHome")}</Link>
      </div>
    </section>
  );
}
