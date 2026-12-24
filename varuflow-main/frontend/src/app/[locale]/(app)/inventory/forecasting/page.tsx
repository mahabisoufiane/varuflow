import { redirect } from "@/i18n/navigation";

// The forecast lives under analytics.
export default async function ForecastingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  redirect({ href: "/analytics/forecasting", locale });
}
