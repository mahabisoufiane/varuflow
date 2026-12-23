import NotAvailable from "@/components/app/NotAvailable";

// The API has no NPS survey campaigns for customers.
export default function SurveysPage() {
  return <NotAvailable titleKey="title_surveys" />;
}
