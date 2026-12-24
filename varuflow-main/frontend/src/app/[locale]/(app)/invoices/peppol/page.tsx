import NotAvailable from "@/components/app/NotAvailable";

// The API has no Peppol registration; only per-invoice XML export exists.
export default function PeppolPage() {
  return <NotAvailable titleKey="title_peppol" />;
}
