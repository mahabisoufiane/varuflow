"use client";

import { api } from "@/lib/api-client";
import { CARD_PAYMENTS_OPEN } from "@/lib/card-payments";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useRouter, useParams } from "next/navigation";
import { EmptyState } from "@/components/ui/EmptyState";
import { EmptyInvoices } from "@/components/illustrations";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Link } from "@/i18n/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { ArrowLeft, Mail, Link2, CheckCircle2, Clock } from "lucide-react";
import styles from "./page.module.scss";

interface LineItem { id: string; description: string; quantity: string; unit_price: string; tax_rate: string; line_total: string; }
interface Payment { id: string; amount: string; payment_date: string; method: string; reference: string | null; }
interface Invoice {
  id: string; invoice_number: string; status: string;
  issue_date: string; due_date: string; notes: string | null;
  subtotal: string; vat_amount: string; total_sek: string; currency: string;
  stripe_payment_link_url: string | null;
  stripe_payment_link_status: string | null;
  invoice_type: string;
  deposit_amount: string | null;
  parent_invoice_id: string | null;
  customer: { company_name: string; org_number: string | null; vat_number: string | null; email: string | null; address: string | null; };
  line_items: LineItem[];
}

const STATUS_MODULE: Record<string, keyof typeof styles> = {
  DRAFT:   "statusDraft",
  SENT:    "statusSent",
  PAID:    "statusPaid",
  OVERDUE: "statusOverdue",
};

const NEXT_STATUS: Record<string, string | null> = { DRAFT: "SENT", SENT: "PAID", OVERDUE: "PAID", PAID: null };

export default function InvoiceDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const locale = useLocale();
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [due, setDue] = useState(0);
  const [seller, setSeller] = useState<{ vat_number: string | null; payment_details: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendMsg, setSendMsg] = useState<string | null>(null);
  const [linkSending, setLinkSending] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [payForm, setPayForm] = useState({ amount: "", payment_date: "", method: "BANK_TRANSFER", reference: "" });
  const [paying, setPaying] = useState(false);
  const [peppolExporting, setPeppolExporting] = useState(false);
  const [receiptSending, setReceiptSending] = useState(false);
  const t = useTranslations("invoice");
  const format = useFormatter();
  const day = (iso: string) => format.dateTime(new Date(`${iso}T12:00:00`), { dateStyle: "medium" });
  const number = (n: number | string) => format.number(Number(n), { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  async function load() {
    try {
      const [inv, pays] = await Promise.all([
        api.get<Invoice>(`/api/invoicing/invoices/${params.id}`),
        // The answer is a page of payments with what is still owed, not a bare list.
        api.get<{ items: Payment[]; due: string }>(`/api/invoicing/invoices/${params.id}/payments?limit=100`),
      ]);
      setInvoice(inv);
      setPayments(pays.items);
      setDue(Number(pays.due));
      setError(null);
    } catch (e: any) { setError(e.message); } finally { setLoading(false); }
  }

  useEffect(() => {
    api.get<{ organization: { vat_number: string | null; payment_details: string | null } }>("/api/auth/me", { silent: true })
      .then((me) => setSeller(me.organization)).catch(() => {});
  }, []);

  async function download(path: string, name: string) {
    // It tells what went wrong by itself.
    await api.downloadBlob(`/api/invoicing/invoices/${params.id}/${path}`, name).catch(() => {});
  }

  useEffect(() => { load(); }, [params.id]);

  async function advanceStatus() {
    if (!invoice) return;
    const next = NEXT_STATUS[invoice.status];
    if (!next) return;
    setUpdating(true);
    try {
      await api.patch(`/api/invoicing/invoices/${invoice.id}/status`, { status: next });
      toast.success(t("nowStatus", { number: invoice.invoice_number, status: t(`status.${next}`) }));
      await load();
    } catch (e: any) { toast.error(e.message); } finally { setUpdating(false); }
  }

  async function handlePayment(e: React.FormEvent) {
    e.preventDefault(); setPaying(true); setError(null);
    try {
      await api.post(`/api/invoicing/invoices/${params.id}/payments`, {
        amount: Number(payForm.amount),
        payment_date: payForm.payment_date,
        method: payForm.method,
        reference: payForm.reference || null,
      });
      setPayOpen(false);
      toast.success(t("paymentSaved"));
      await load();
    } catch (e: any) { toast.error(e.message); } finally { setPaying(false); }
  }

  async function handleSendEmail() {
    if (!invoice) return;
    setSending(true); setSendMsg(null); setError(null);
    try {
      const res = await api.post<{ status: string; to?: string; reason?: string }>(
        `/api/invoicing/invoices/${invoice.id}/send`, {}
      );
      if (res.status === "sent") {
        toast.success(t("sentTo", { email: res.to ?? "" }));
        setSendMsg(t("sentTo", { email: res.to ?? "" }));
      } else setError(t("mailOff"));
    } catch (e: any) { toast.error(e.message); } finally { setSending(false); }
  }

  async function handleSendPaymentLink() {
    if (!invoice) return;
    setLinkSending(true); setError(null);
    try {
      await api.post(`/api/invoicing/invoices/${invoice.id}/payment-link`, {});
      await load();
    } catch (e: any) { setError(e.message); } finally { setLinkSending(false); }
  }

  async function handlePeppolExport() {
    if (!invoice) return;
    setPeppolExporting(true); setError(null);
    try {
      await api.downloadBlob(
        `/api/einvoice/peppol/${invoice.id}`,
        `varuflow-invoice-${invoice.invoice_number}.xml`,
        "POST",
      );
    } catch (e: any) { setError(e.message); } finally { setPeppolExporting(false); }
  }

  async function handleSendDepositReceipt() {
    if (!invoice) return;
    setReceiptSending(true); setSendMsg(null); setError(null);
    try {
      const res = await api.post<{ status: string; to?: string; reason?: string }>(
        `/api/invoicing/invoices/${invoice.id}/deposit-receipt`, {}
      );
      if (res.status === "sent") setSendMsg(t("sentTo", { email: res.to ?? "" }));
      else setError(t("mailOff"));
    } catch (e: any) { setError(e.message); } finally { setReceiptSending(false); }
  }

  async function handleDelete() {
    if (!confirm(t("deleteAsk"))) return;
    try {
      await api.delete(`/api/invoicing/invoices/${invoice!.id}`);
      router.push("/invoices");
    } catch (e: any) { setError(e.message); }
  }

  if (loading) return (
    <div className="space-y-4 animate-pulse">
      <div className="h-8 w-48 rounded bg-gray-100" />
      <div className="h-48 rounded-xl bg-gray-100" />
    </div>
  );
  if (!invoice) return (
    <EmptyState
      illustration={<EmptyInvoices />}
      title={error ?? t("notFound")}
      description={t("notFoundText")}
      action={<Link href="/invoices" className="vf-btn text-xs">{t("back")}</Link>}
    />
  );

  const cur = invoice.currency || "SEK";
  const deposit = invoice.invoice_type === "final" ? Number(invoice.deposit_amount ?? 0) : 0;
  const missing = seller && [!seller.vat_number && t("missingVat"), !seller.payment_details && t("missingPayment")].filter(Boolean);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Button asChild variant="ghost" size="sm" className="mb-2 -ml-2 text-muted-foreground">
          <Link href="/invoices"><ArrowLeft className="mr-1 h-3.5 w-3.5" />{t("title")}</Link>
        </Button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-[var(--vf-text-primary)]">{invoice.invoice_number}</h1>
            <div className="flex items-center gap-2 mt-1">
              <span className={styles[STATUS_MODULE[invoice.status] ?? "statusDraft"]}>{t(`status.${invoice.status}`)}</span>
              {invoice.invoice_type !== "standard" && (
                <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${invoice.invoice_type === "deposit" ? "bg-purple-100 text-purple-700" : "bg-teal-100 text-teal-700"}`}>
                  {t(invoice.invoice_type === "deposit" ? "deposit" : "final")}
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => download("pdf", `${invoice.invoice_number}.pdf`)}>PDF</Button>
            <Button variant="ghost" size="sm" disabled={peppolExporting} onClick={handlePeppolExport}>
              {t(peppolExporting ? "working" : "peppol")}
            </Button>
            {locale === "no" && (
              <Button variant="ghost" size="sm" onClick={() => download("ehf", `${invoice.invoice_number}-ehf.xml`)}>
                EHF XML
              </Button>
            )}
            {invoice.status !== "DRAFT" && invoice.customer.email && (
              <Button variant="outline" size="sm" disabled={sending} onClick={handleSendEmail}>
                <Mail className="mr-1.5 h-3.5 w-3.5" />{t(sending ? "sending" : "email")}
              </Button>
            )}
            {invoice.invoice_type === "deposit" && invoice.status === "PAID" && invoice.customer.email && (
              <Button variant="outline" size="sm" disabled={receiptSending} onClick={handleSendDepositReceipt}>
                <Mail className="mr-1.5 h-3.5 w-3.5" />{t(receiptSending ? "sending" : "receipt")}
              </Button>
            )}
            {/* A payment already made by card stays visible. */}
            {!CARD_PAYMENTS_OPEN && invoice.stripe_payment_link_status === "paid" && (
              <span className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium bg-green-100 text-green-700">
                <CheckCircle2 className="h-3 w-3" />{t("linkPaid")}
              </span>
            )}
            {CARD_PAYMENTS_OPEN && (invoice.status === "SENT" || invoice.status === "OVERDUE") && invoice.customer.email && (
              invoice.stripe_payment_link_url && invoice.stripe_payment_link_status !== "expired" ? (
                <div className="flex items-center gap-1.5">
                  {invoice.stripe_payment_link_status === "paid" ? (
                    <span className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium bg-green-100 text-green-700">
                      <CheckCircle2 className="h-3 w-3" />{t("linkPaid")}
                    </span>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium bg-yellow-100 text-yellow-700">
                        <Clock className="h-3 w-3" />{t("linkSent")}
                      </span>
                      <Button variant="ghost" size="sm" onClick={() => window.open(invoice.stripe_payment_link_url!, "_blank")}>
                        <Link2 className="mr-1 h-3.5 w-3.5" />{t("open")}
                      </Button>
                    </>
                  )}
                </div>
              ) : (
                <Button variant="outline" size="sm" disabled={linkSending} onClick={handleSendPaymentLink}>
                  <Link2 className="mr-1.5 h-3.5 w-3.5" />{t(linkSending ? "sending" : "sendLink")}
                </Button>
              )
            )}
            {NEXT_STATUS[invoice.status] && (
              <Button size="sm" className="bg-[var(--vf-brand-primary)] hover:bg-[var(--vf-brand-primary-hover)] text-white" disabled={updating} onClick={advanceStatus}>
                {t(invoice.status === "DRAFT" ? "markSent" : "markPaid")}
              </Button>
            )}
            {(invoice.status === "SENT" || invoice.status === "OVERDUE") && (
              <Button variant="outline" size="sm" onClick={() => { setPayForm((f) => ({ ...f, amount: due.toFixed(2), payment_date: new Date().toISOString().slice(0, 10) })); setPayOpen(true); }}>
                {t("record")}
              </Button>
            )}
            {invoice.status === "DRAFT" && (
              <Button variant="ghost" size="sm" className="text-red-500 hover:text-red-700" onClick={handleDelete}>{t("delete")}</Button>
            )}
          </div>
          {sendMsg && <p className="mt-1 text-xs text-green-600">{sendMsg}</p>}
        </div>
      </div>

      {!!missing?.length && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {t("missing", { what: missing.join(", ") })}{" "}
          <Link href="/settings" className="font-semibold underline underline-offset-2">{t("missingGo")}</Link>
        </p>
      )}
      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{error}</div>}

      {/* Customer + dates */}
      <div className="rounded-xl border bg-white p-6 grid gap-6 sm:grid-cols-2">
        <div>
          <p className="text-xs text-muted-foreground mb-1">{t("to")}</p>
          <p className="font-semibold text-gray-900">{invoice.customer.company_name}</p>
          {invoice.customer.org_number && <p className="text-sm text-muted-foreground">{t("org")} {invoice.customer.org_number}</p>}
          {invoice.customer.vat_number && <p className="text-sm text-muted-foreground">{t("vatNo")} {invoice.customer.vat_number}</p>}
          {invoice.customer.email && <p className="text-sm text-muted-foreground">{invoice.customer.email}</p>}
          {invoice.customer.address && <p className="text-sm text-muted-foreground">{invoice.customer.address}</p>}
        </div>
        <div className="space-y-2">
          <div>
            <p className="text-xs text-muted-foreground">{t("issued")}</p>
            <p className="text-sm font-medium">{day(invoice.issue_date)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t("dueDate")}</p>
            <p className="text-sm font-medium">{day(invoice.due_date)}</p>
          </div>
          {invoice.notes && (
            <div>
              <p className="text-xs text-muted-foreground">{t("notes")}</p>
              <p className="text-sm">{invoice.notes}</p>
            </div>
          )}
        </div>
      </div>

      {/* Line items */}
      <div className="rounded-xl border bg-white overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-xs text-gray-600">
            <tr>
              <th className="px-4 py-3 text-left">{t("what")}</th>
              <th className="hidden px-4 py-3 text-right sm:table-cell">{t("qty")}</th>
              <th className="hidden px-4 py-3 text-right sm:table-cell">{t("price")}</th>
              <th className="hidden px-4 py-3 text-right sm:table-cell">{t("vat")}</th>
              <th className="px-4 py-3 text-right">{t("amount")} {cur}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {invoice.line_items.map((li) => (
              <tr key={li.id}>
                <td className="px-4 py-3">
                  {li.description}
                  <span className="block text-xs text-muted-foreground sm:hidden">
                    {format.number(Number(li.quantity))} × {number(li.unit_price)}, {t("vat")} {format.number(Number(li.tax_rate))} %
                  </span>
                </td>
                <td className="hidden px-4 py-3 text-right font-mono sm:table-cell">{format.number(Number(li.quantity))}</td>
                <td className="hidden px-4 py-3 text-right font-mono sm:table-cell">{number(li.unit_price)}</td>
                <td className="hidden px-4 py-3 text-right text-muted-foreground sm:table-cell">{format.number(Number(li.tax_rate))} %</td>
                <td className="px-4 py-3 text-right font-mono">{number(li.line_total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="border-t bg-gray-50 py-2 text-sm">
          {([
            [t("net"), invoice.subtotal],
            [t("vat"), invoice.vat_amount],
            [`${t("total")} ${cur}`, invoice.total_sek, true],
            ...(deposit > 0 ? [
              [t("less"), -deposit],
              [`${t("toPay")} ${cur}`, Math.max(0, Number(invoice.total_sek) - deposit), true],
            ] : []),
          ] as [string, string | number, boolean?][]).map(([label, value, strong]) => (
            <div key={label} className={`flex justify-between gap-6 px-4 py-1.5 sm:justify-end ${strong ? "font-bold text-[var(--vf-text-primary)]" : "text-muted-foreground"}`}>
              <dt>{label}</dt>
              <dd className="text-right font-mono sm:w-32">{number(value)}</dd>
            </div>
          ))}
        </dl>
      </div>

      {/* Payments */}
      {payments.length > 0 && (
        <div className="rounded-xl border bg-white p-6 space-y-3">
          <h2 className="font-semibold text-gray-900">{t("payments")}</h2>
          <div className="divide-y">
            {payments.map((p) => (
              <div key={p.id} className="flex items-center justify-between py-2 text-sm">
                <span className="text-muted-foreground">{day(p.payment_date)}, {t(`method.${p.method}`)}{p.reference ? `, ${p.reference}` : ""}</span>
                <span className="font-mono font-medium">{number(p.amount)} {cur}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {invoice.status !== "DRAFT" && invoice.status !== "PAID" && due > 0 && due < Number(invoice.total_sek) && (
        <p className="flex justify-between rounded-xl border bg-white px-6 py-4 text-sm font-semibold text-gray-900">
          <span>{t("left")}</span>
          <span className="font-mono">{number(due)} {cur}</span>
        </p>
      )}

      {/* Record payment dialog */}
      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>{t("record")}</DialogTitle></DialogHeader>
          <form onSubmit={handlePayment} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label htmlFor="pay-amount">{t("amount")} {cur}</Label>
              <input id="pay-amount" type="number" step="0.01" min="0.01" required value={payForm.amount}
                onChange={(e) => setPayForm((f) => ({ ...f, amount: e.target.value }))}
                className="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-[var(--vf-brand-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--vf-brand-primary)]" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pay-date">{t("payDate")}</Label>
              <input id="pay-date" type="date" required value={payForm.payment_date}
                onChange={(e) => setPayForm((f) => ({ ...f, payment_date: e.target.value }))}
                className="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-[var(--vf-brand-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--vf-brand-primary)]" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pay-method">{t("payMethod")}</Label>
              <select id="pay-method" value={payForm.method} onChange={(e) => setPayForm((f) => ({ ...f, method: e.target.value }))}
                className="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-[var(--vf-brand-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--vf-brand-primary)]">
                <option value="BANK_TRANSFER">{t("method.BANK_TRANSFER")}</option>
                <option value="CARD">{t("method.CARD")}</option>
                <option value="CASH">{t("method.CASH")}</option>
                <option value="OTHER">{t("method.OTHER")}</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pay-ref">{t("payRef")}</Label>
              <input id="pay-ref" value={payForm.reference} onChange={(e) => setPayForm((f) => ({ ...f, reference: e.target.value }))}
                className="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-[var(--vf-brand-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--vf-brand-primary)]" />
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <div className="flex justify-end gap-3 pt-2">
              <Button type="button" variant="outline" onClick={() => setPayOpen(false)}>{t("cancel")}</Button>
              <Button type="submit" disabled={paying} className="bg-[var(--vf-brand-primary)] hover:bg-[var(--vf-brand-primary-hover)] text-white">
                {t(paying ? "saving" : "savePayment")}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
