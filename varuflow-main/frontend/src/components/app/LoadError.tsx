"use client";

// Shown when a request failed, so a failure never looks like an empty list.

import { useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";

export default function LoadError({ onRetry }: { onRetry?: () => void }) {
  const t = useTranslations("notAvailable");
  return (
    <div role="alert" data-testid="load-error" className="vf-section flex flex-col items-center gap-3 px-6 py-12 text-center">
      <AlertTriangle className="h-8 w-8 text-red-500" aria-hidden="true" />
      <p className="vf-text-1 text-sm font-medium">{t("load_error")}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="vf-btn-secondary text-sm">
          {t("retry")}
        </button>
      )}
    </div>
  );
}
