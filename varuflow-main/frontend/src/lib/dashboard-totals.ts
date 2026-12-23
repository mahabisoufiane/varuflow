// File: src/lib/dashboard-totals.ts
// Purpose: the numbers behind the dashboard's "Outstanding" and "Low stock"
// cards. Pure functions, tested by scripts/test_app_i18n.mjs.

/** One unpaid invoice in GET /api/invoicing/aging. total_sek is what is left to
 *  pay (gross minus recorded payments), not the invoice total. */
export interface AgingInvoice {
  customer: string;
  invoice_number: string;
  invoice_id: string;
  total_sek: string;
  due_date: string;
  days_overdue: number;
}

/** GET /api/invoicing/aging covers every SENT and OVERDUE invoice. */
export interface AgingReport {
  current: AgingInvoice[];
  days_1_30: AgingInvoice[];
  days_31_60: AgingInvoice[];
  days_61_90: AgingInvoice[];
  days_90_plus: AgingInvoice[];
  total_outstanding: string;
}

export interface Receivables {
  total: number;
  count: number;
  overdueCount: number;
  /** The invoices to show, longest overdue first. */
  first: AgingInvoice[];
}

export function summariseReceivables(report: AgingReport, show = 6): Receivables {
  const overdue = [
    ...report.days_90_plus, ...report.days_61_90, ...report.days_31_60, ...report.days_1_30,
  ];
  const all = [...overdue, ...report.current];
  return {
    total: Number(report.total_outstanding),
    count: all.length,
    overdueCount: overdue.length,
    first: all.slice(0, show),
  };
}

/** Reads a limit/offset list to the end. Throws rather than returning a part of
 *  it, so that a caller never shows a cut-off count as the total. */
export async function fetchAllPages<T>(
  getPage: (limit: number, offset: number) => Promise<T[]>,
  pageSize = 1000,
  maxPages = 100,
): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const batch = await getPage(pageSize, page * pageSize);
    rows.push(...batch);
    if (batch.length < pageSize) return rows;
  }
  throw new Error("Too many rows to count");
}
