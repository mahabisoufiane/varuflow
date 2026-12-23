import { Words } from "@/components/motion/Words";
import { OrderFilm } from "@/components/film/OrderFilm";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { DemoForm } from "@/components/site/DemoForm";
import { Desk } from "@/components/site/Desk";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "demo" });
  return pageMetadata({
    locale,
    path: "/demo",
    title: t("metaTitle"),
    description: t("metaDescription"),
  });
}

export default async function DemoPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("demo");

  return (
    <section className="split meet">
      <div className="meet-left">
      <div className="say">
        <h1 className="giant"><Words>{t("title")}</Words></h1>
        <p className="lead">{t("sub")}</p>
      </div>
      <OrderFilm from={10.2} to={15.2} />
      </div>
      <Desk>
        <div className="paper"><DemoForm /></div>
      </Desk>
    </section>
  );
}
