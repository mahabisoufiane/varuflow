import NotAvailable from "@/components/app/NotAvailable";

// The API stores Zapier and Make hooks but never sends an event to them.
export default function ZapierPage() {
  return <NotAvailable titleKey="title_zapier" />;
}
