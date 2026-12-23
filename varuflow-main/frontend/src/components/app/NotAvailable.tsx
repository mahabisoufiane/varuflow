"use client";

// Shown where a page or button exists but the function behind it does not.
// Say so plainly: no sample data, no success message, no dead button.

import { useTranslations } from "next-intl";
import { Clock } from "lucide-react";

export default function NotAvailable({ titleKey }: { titleKey?: string }) {
  const t = useTranslations("notAvailable");
  return (
    <div className="space-y-6" data-testid="not-available">
      {titleKey && <h1 className="vf-text-1 text-2xl font-semibold">{t(titleKey)}</h1>}
      <div className="vf-section flex flex-col items-center gap-3 px-6 py-12 text-center">
        <Clock className="vf-text-m h-8 w-8" aria-hidden="true" />
        <p className="vf-text-1 text-sm font-medium">{t("message")}</p>
      </div>
    </div>
  );
}
