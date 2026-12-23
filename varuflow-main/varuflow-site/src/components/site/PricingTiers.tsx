"use client";

// The price list with a choice of billing period.
import { useState } from "react";
import { useTranslations } from "next-intl";
import { PriceList } from "./PriceList";
import type { AppLocale } from "@/lib/links";

export function PricingTiers({ locale }: { locale: AppLocale }) {
  const t = useTranslations("pricingPage");
  const [yearly, setYearly] = useState(false);
  return (
    <div className="period">
      <div role="group" aria-label={`${t("billing.monthly")} / ${t("billing.yearly")}`} className="switch">
        {[false, true].map((y) => <button key={String(y)} type="button" aria-pressed={yearly === y} onClick={() => setYearly(y)}>{t(y ? "billing.yearly" : "billing.monthly")}</button>)}
      </div>
      <PriceList locale={locale} yearly={yearly} />
    </div>
  );
}
