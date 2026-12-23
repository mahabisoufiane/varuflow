"use client";

import { api } from "@/lib/api-client";
import { useRole } from "@/components/app/RoleContext";
import { fetchAllPages } from "@/lib/dashboard-totals";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useRouter } from "@/i18n/navigation";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useIntlLocale } from "@/hooks/useIntlLocale";
import { Link } from "@/i18n/navigation";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";

interface Customer { id: string; company_name: string; payment_terms_days: number; }
interface Product { id: string; name: string; sku: string; sell_price: string; tax_rate: string; }
interface LineItem { description: string; product_id: string; quantity: string; unit_price: string; tax_rate: string; }
interface ExistingInvoice { id: string; invoice_number: string; total_sek: string; invoice_type: string; deposit_amount: string | null; }

type InvoiceType = "standard" | "deposit" | "final";

const INVOICE_TYPES: InvoiceType[] = ["standard", "deposit", "final"];

function todayStr() { return new Date().toISOString().slice(0, 10); }
function addDays(d: string, n: number) {
  const dt = new Date(d); dt.setDate(dt.getDate() + n); return dt.toISOString().slice(0, 10);
}

export default function NewInvoicePage() {
  const { currency: cur } = useRole();
  const tr = useTranslations();
  const tag = useIntlLocale();
  const money = (n: number) => n.toLocaleString(tag, { minimumFractionDigits: 2 });
  const router = useRouter();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [issueDate, setIssueDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<LineItem[]>([{ description: "", product_id: "", quantity: "1", unit_price: "", tax_rate: "25" }]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invoiceType, setInvoiceType] = useState<InvoiceType>("standard");
  const [parentInvoiceId, setParentInvoiceId] = useState("");
  const [customerInvoices, setCustomerInvoices] = useState<ExistingInvoice[]>([]);

  useEffect(() => {
    const t = todayStr();
    setIssueDate(t);
    setDueDate(addDays(t, 30));
  }, []);

  const [loadingRefs, setLoadingRefs] = useState(true);
  const [touched, setTouched] = useState({ customer: false, due: false });
  useEffect(() => {
    Promise.all([
      fetchAllPages((limit, offset) => api.get<Customer[]>(`/api/invoicing/customers?is_active=true&limit=${limit}&offset=${offset}`), 500),
      fetchAllPages((limit, skip) => api.get<{ items: Product[] }>(`/api/inventory/products?is_active=true&limit=${limit}&skip=${skip}`).then((r) => r.items), 200),
    ]).then(([c, p]) => {
      setCustomers(c);
      setProducts(p);
      const wanted = new URLSearchParams(location.search).get("customer");
      if (wanted && c.some((x) => x.id === wanted)) setCustomerId(wanted);
    })
      .catch((e) => setError(e.message))
      .finally(() => setLoadingRefs(false));
  }, []);

  async function loadCustomerDepositInvoices(cid: string) {
    if (!cid) { setCustomerInvoices([]); return; }
    try {
      const data = await api.get<ExistingInvoice[] | { invoices: ExistingInvoice[] }>(`/api/invoicing/invoices?customer_id=${cid}&limit=100`);
      const list: ExistingInvoice[] = Array.isArray(data) ? data : (data as any).invoices ?? [];
      setCustomerInvoices(list.filter((i) => i.invoice_type === "deposit"));
    } catch { setCustomerInvoices([]); }
  }

  function handleCustomerChange(id: string) {
    setCustomerId(id);
    const c = customers.find((c) => c.id === id);
    if (c) setDueDate(addDays(issueDate, c.payment_terms_days));
    setParentInvoiceId("");
    if (invoiceType === "final") loadCustomerDepositInvoices(id);
  }

  function handleTypeChange(t: InvoiceType) {
    setInvoiceType(t);
    setParentInvoiceId("");
    if (t === "final") loadCustomerDepositInvoices(customerId);
  }

  function setItem(i: number, field: keyof LineItem, value: string) {
    setItems((prev) => prev.map((item, idx) => {
      if (idx !== i) return item;
      const updated = { ...item, [field]: value };
      if (field === "product_id") {
        const p = products.find((pr) => pr.id === value);
        if (p) { updated.description = p.name; updated.unit_price = p.sell_price; updated.tax_rate = String(Number(p.tax_rate)); }
      }
      return updated;
    }));
  }

  function addLine() { setItems((prev) => [...prev, { description: "", product_id: "", quantity: "1", unit_price: "", tax_rate: "25" }]); }
  function removeLine(i: number) { setItems((prev) => prev.filter((_, idx) => idx !== i)); }

  const subtotal = items.reduce((s, it) => s + (Number(it.unit_price) * Number(it.quantity) || 0), 0);
  const vat = items.reduce((s, it) => s + (Number(it.unit_price) * Number(it.quantity) * Number(it.tax_rate) / 100 || 0), 0);
  const selectedParent = customerInvoices.find((i) => i.id === parentInvoiceId);
  const depositOffset = selectedParent?.deposit_amount ? Number(selectedParent.deposit_amount) : 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (invoiceType === "final" && !parentInvoiceId) {
      setError(tr("app.invoiceNew.selectDepositError"));
      return;
    }
    setSaving(true); setError(null);
    try {
      const inv = await api.post<{ id: string }>("/api/invoicing/invoices", {
        customer_id: customerId,
        issue_date: issueDate,
        due_date: dueDate,
        notes: notes || null,
        invoice_type: invoiceType,
        parent_invoice_id: parentInvoiceId || null,
        items: items.map((it) => ({
          product_id: it.product_id || null,
          description: it.description,
          quantity: Number(it.quantity),
          unit_price: it.unit_price,
          tax_rate: it.tax_rate,
        })),
      });
      router.push(`/invoices/${inv.id}`);
    } catch (e: any) { setError(e.message); } finally { setSaving(false); }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Button asChild variant="ghost" size="sm" className="mb-2 -ml-2 text-muted-foreground">
          <Link href="/invoices"><ArrowLeft className="mr-1 h-3.5 w-3.5" />{tr("nav.invoices")}</Link>
        </Button>
        <h1 className="text-2xl font-bold text-[var(--vf-text-primary)]">{tr("console.create.newInvoice")}</h1>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Invoice type selector */}
        <div className="rounded-xl border bg-white p-6 space-y-3">
          <h2 className="font-semibold text-gray-900">{tr("app.invoiceNew.typeHeading")}</h2>
          <div className="grid grid-cols-3 gap-3">
            {INVOICE_TYPES.map((t) => (
              <button key={t} type="button" onClick={() => handleTypeChange(t)}
                className={`rounded-lg border p-3 text-left transition-colors ${invoiceType === t ? "border-[var(--vf-brand-primary)] bg-[var(--vf-brand-primary)]/5 ring-1 ring-[var(--vf-brand-primary)]/20" : "hover:border-gray-300"}`}>
                <p className={`text-sm font-medium ${invoiceType === t ? "text-[var(--vf-text-primary)]" : "text-gray-700"}`}>{tr(`app.invoiceNew.type.${t}`)}</p>
                <p className="text-xs text-gray-400 mt-0.5">{tr(`app.invoiceNew.typeText.${t}`)}</p>
              </button>
            ))}
          </div>

          {invoiceType === "final" && (
            <div className="space-y-1.5 pt-1 border-t mt-3">
              <Label>{tr("app.invoiceNew.depositLabel")}</Label>
              {customerInvoices.length === 0 ? (
                <p className="text-xs text-amber-600">
                  {customerId ? tr("app.invoiceNew.noDeposits") : tr("app.invoiceNew.selectCustomerFirst")}
                </p>
              ) : (
                <select required value={parentInvoiceId} onChange={(e) => setParentInvoiceId(e.target.value)}
                  className="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-[var(--vf-brand-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--vf-brand-primary)]">
                  <option value="">{tr("app.invoiceNew.selectDeposit")}</option>
                  {customerInvoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoice_number} — {money(Number(inv.total_sek))} {cur}
                    </option>
                  ))}
                </select>
              )}
              {selectedParent && (
                <p className="text-xs text-gray-500">
                  {tr.rich("app.invoiceNew.depositPaid", {
                    amount: (chunks) => <span className="font-medium text-green-600">{chunks}</span>,
                    value: `${money(depositOffset)} ${cur}`,
                  })}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="rounded-xl border bg-white p-6 space-y-4">
          <h2 className="font-semibold text-gray-900">{tr("app.invoiceNew.details")}</h2>
          <div className="space-y-1.5">
            <Label>{tr("app.invoiceNew.customerLabel")}</Label>
            <select required disabled={loadingRefs} value={customerId} onBlur={() => setTouched((t) => ({ ...t, customer: true }))} onChange={(e) => handleCustomerChange(e.target.value)} data-testid="customer-select"
              className="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-[var(--vf-brand-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--vf-brand-primary)]">
              <option value="">{loadingRefs ? tr("app.invoiceNew.loadingCustomers") : tr("app.invoiceNew.selectCustomer")}</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.company_name}</option>)}
            </select>
            {touched.customer && !customerId && (
              <p className="mt-1 text-xs text-[var(--vf-danger)]">{tr("app.invoiceNew.customerRequired")}</p>
            )}
            {!loadingRefs && customers.length === 0 && (
              <p className="text-xs text-muted-foreground">
                {tr.rich("app.invoiceNew.noCustomers", {
                  link: (chunks) => <Link href="/customers" className="text-[var(--vf-text-primary)] underline">{chunks}</Link>,
                })}
              </p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>{tr("app.invoiceNew.issueDateLabel")}</Label>
              <input type="date" required value={issueDate} onChange={(e) => setIssueDate(e.target.value)}
                className="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-[var(--vf-brand-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--vf-brand-primary)]" />
            </div>
            <div className="space-y-1.5">
              <Label>{tr("app.invoiceNew.dueDateLabel")}</Label>
              <input type="date" required value={dueDate} onBlur={() => setTouched((t) => ({ ...t, due: true }))} onChange={(e) => setDueDate(e.target.value)}
                className="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-[var(--vf-brand-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--vf-brand-primary)]" />
              {touched.due && !dueDate && (
                <p className="mt-1 text-xs text-[var(--vf-danger)]">{tr("app.invoiceNew.dueDateRequired")}</p>
              )}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>{tr("app.common.notes")}</Label>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={tr("app.invoiceNew.notesPlaceholder")}
              className="block w-full resize-none rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-[var(--vf-brand-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--vf-brand-primary)]" />
          </div>
        </div>

        <div className="rounded-xl border bg-white p-6 space-y-4">
          <h2 className="font-semibold text-gray-900">{tr("app.common.lineItems")}</h2>
          <div className="space-y-3">
            {items.map((item, i) => (
              <div key={i} className="grid grid-cols-12 gap-2 items-end">
                <div className="col-span-4 space-y-1.5">
                  {i === 0 && <Label>{tr("app.invoiceNew.productOptional")}</Label>}
                  <select value={item.product_id} onChange={(e) => setItem(i, "product_id", e.target.value)}
                    className="block w-full rounded-md border border-gray-300 px-2 py-2 text-sm focus:border-[var(--vf-brand-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--vf-brand-primary)]">
                    <option value="">{tr("app.invoiceNew.customLine")}</option>
                    {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
                <div className="col-span-3 space-y-1.5">
                  {i === 0 && <Label>{tr("app.invoiceNew.descriptionLabel")}</Label>}
                  <input required value={item.description} onChange={(e) => setItem(i, "description", e.target.value)}
                    placeholder={tr("app.invoiceNew.descriptionPlaceholder")}
                    className="block w-full rounded-md border border-gray-300 px-2 py-2 text-sm focus:border-[var(--vf-brand-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--vf-brand-primary)]" />
                </div>
                <div className="col-span-1 space-y-1.5">
                  {i === 0 && <Label>{tr("app.common.qty")}</Label>}
                  <input type="number" min="0.001" step="0.001" required value={item.quantity}
                    onChange={(e) => setItem(i, "quantity", e.target.value)}
                    className="block w-full rounded-md border border-gray-300 px-2 py-2 text-sm focus:border-[var(--vf-brand-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--vf-brand-primary)]" />
                </div>
                <div className="col-span-2 space-y-1.5">
                  {i === 0 && <Label>{tr("app.common.priceSek")}</Label>}
                  <input type="number" step="0.01" min="0" required value={item.unit_price}
                    onChange={(e) => setItem(i, "unit_price", e.target.value)}
                    className="block w-full rounded-md border border-gray-300 px-2 py-2 text-sm focus:border-[var(--vf-brand-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--vf-brand-primary)]" />
                </div>
                <div className="col-span-1 space-y-1.5">
                  {i === 0 && <Label>{tr("app.invoiceNew.vatPct")}</Label>}
                  <select value={item.tax_rate} onChange={(e) => setItem(i, "tax_rate", e.target.value)}
                    className="block w-full rounded-md border border-gray-300 px-1 py-2 text-sm focus:border-[var(--vf-brand-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--vf-brand-primary)]">
                    <option value="25">25%</option>
                    <option value="12">12%</option>
                    <option value="6">6%</option>
                    <option value="0">0%</option>
                  </select>
                </div>
                <div className={`col-span-1 ${i === 0 ? "pb-0.5" : ""}`}>
                  {items.length > 1 && (
                    <Button type="button" variant="ghost" size="sm" className="h-9 w-9 p-0 text-red-400 hover:text-red-600" onClick={() => removeLine(i)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <Button type="button" variant="outline" size="sm" onClick={addLine} data-testid="add-line-item">
            <Plus className="mr-1.5 h-3.5 w-3.5" />{tr("app.common.addLine")}
          </Button>

          <div className="flex justify-end border-t pt-3">
            <div className="text-right space-y-1 min-w-[220px]">
              <div className="flex justify-between gap-8 text-sm text-muted-foreground">
                <span>{tr("app.common.subtotal")}</span>
                <span className="font-mono">{money(subtotal)} {cur}</span>
              </div>
              <div className="flex justify-between gap-8 text-sm text-muted-foreground">
                <span>{tr("app.common.vat")}</span>
                <span className="font-mono">{money(vat)} {cur}</span>
              </div>
              {invoiceType === "final" && depositOffset > 0 && (
                <div className="flex justify-between gap-8 text-sm text-green-600">
                  <span>{tr("app.invoiceNew.lessDeposit")}</span>
                  <span className="font-mono">-{money(depositOffset)} {cur}</span>
                </div>
              )}
              <div className="flex justify-between gap-8 text-base font-bold text-[var(--vf-text-primary)]">
                <span>{invoiceType === "final" && depositOffset > 0 ? tr("app.invoiceNew.totalDue") : tr("app.common.total")}</span>
                <span className="font-mono">
                  {money(invoiceType === "final" && depositOffset > 0
                    ? Math.max(0, subtotal + vat - depositOffset)
                    : subtotal + vat
                  )} {cur}
                </span>
              </div>
            </div>
          </div>
        </div>

        {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}

        <div className="flex justify-end gap-3">
          <Button type="button" variant="outline" onClick={() => router.back()} data-testid="cancel-invoice">{tr("common.cancel")}</Button>
          <Button type="submit" disabled={saving} className="bg-[var(--vf-brand-primary)] hover:bg-[var(--vf-brand-primary-hover)] text-white" data-testid="save-draft">
            {saving ? tr("app.common.creating") : tr("app.dashboard.createInvoice")}
          </Button>
        </div>
      </form>
    </div>
  );
}
