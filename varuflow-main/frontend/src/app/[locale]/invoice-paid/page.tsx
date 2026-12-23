import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

export const metadata: Metadata = { robots: { index: false } };

/** Where a customer lands after paying an invoice by card. They have no login. */
export default async function InvoicePaidPage({ searchParams }: { searchParams: Promise<{ cancelled?: string }> }) {
  const t = await getTranslations("invoicePaid");
  const key = (await searchParams).cancelled ? "cancelled" : "paid";
  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-sm rounded-xl border bg-white p-8 text-center shadow-sm">
        <h1 className="text-xl font-semibold text-gray-900">{t(`${key}Title`)}</h1>
        <p className="mt-2 text-sm text-gray-700">{t(`${key}Text`)}</p>
      </div>
    </main>
  );
}
