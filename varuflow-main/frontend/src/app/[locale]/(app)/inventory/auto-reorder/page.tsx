import { redirect } from "@/i18n/navigation";

// Auto-reorder has one set of settings per organisation, on the settings page.
export default async function AutoReorderPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  redirect({ href: "/settings/auto-reorder", locale });
}
