"use client";

import NotAvailable from "@/components/app/NotAvailable";

/* No provider (Klarna, Swish, Vipps, mada…) is connected. The old page let people switch them
   on and called them active, although no payment could ever arrive. */
export default function LocalPaymentsPage() {
  return <NotAvailable titleKey="title_local_payments" />;
}
