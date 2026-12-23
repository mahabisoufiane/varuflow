const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://varuflow.vercel.app";

export type AppLocale = "sv" | "en";
export const asLocale = (locale: string): AppLocale => (locale === "en" ? "en" : "sv");
/** Where an account is made, in the visitor's language. */
export const signupUrl = (locale: AppLocale, plan?: string) => `${APP_URL}/${locale}/auth/signup${plan ? `?plan=${plan}` : ""}`;

/** Where a returning customer signs in. */
export const loginUrl = (locale: AppLocale) => `${APP_URL}/${locale}/auth/login`;

/** Prices are in kronor in Swedish and in euro in English. */
export const money = (price: { sek: number; eur: number }, locale: AppLocale) =>
  new Intl.NumberFormat(locale === "sv" ? "sv-SE" : "en-IE", { style: "currency", currency: locale === "sv" ? "SEK" : "EUR", maximumFractionDigits: 0 })
    .format(locale === "sv" ? price.sek : price.eur);
