"use client";

import { useLocale } from "next-intl";
import { intlLocale } from "@/lib/intl-format";

/** The current app locale as a tag for Intl and toLocale* (sv → sv-SE). */
export function useIntlLocale(): string {
  return intlLocale(useLocale());
}
