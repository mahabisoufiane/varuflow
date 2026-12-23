import { redirect } from "@/i18n/navigation";

// API keys are managed on the developer settings page.
export default async function ApiKeysPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  redirect({ href: "/settings/developer", locale });
}
