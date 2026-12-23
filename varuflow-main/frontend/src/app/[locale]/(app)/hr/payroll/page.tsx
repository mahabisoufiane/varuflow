import { redirect } from "@/i18n/navigation";

// Payroll runs live under accounting.
export default async function PayrollPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  redirect({ href: "/accounting/payroll", locale });
}
