import NotAvailable from "@/components/app/NotAvailable";

// The API turns its docs pages off in production and forbids framing them.
export default function ApiDocsPage() {
  return <NotAvailable titleKey="title_api_docs" />;
}
