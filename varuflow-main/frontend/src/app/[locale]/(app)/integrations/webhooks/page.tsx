import NotAvailable from "@/components/app/NotAvailable";

// The API stores webhook addresses but never sends an event to them.
export default function WebhooksPage() {
  return <NotAvailable titleKey="title_webhooks" />;
}
