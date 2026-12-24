"use client";

import { api } from "@/lib/api-client";
import { useMoneyUnit } from "@/components/app/RoleContext";
import { fetchAllPages } from "@/lib/dashboard-totals";
import { Link } from "@/i18n/navigation";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useIntlLocale } from "@/hooks/useIntlLocale";
import { formatDay, formatWhole } from "@/lib/intl-format";
import { cn } from "@/lib/utils";
import { cx } from "@/lib/cx";
import styles from "./page.module.scss";
import {
  AlertTriangle, ArrowRight, CheckCircle2, Clock,
  FileDown, FileText, Plus, Send, TrendingUp,
} from "lucide-react";
import { Stagger, StaggerItem } from "@/components/motion";
import { EmptyState } from "@/components/ui/EmptyState";
import { EmptyInvoices } from "@/components/illustrations";
import ContentPanel from "@/components/console/ContentPanel";

interface Invoice {
  id: string;
  invoice_number: string;
  customer: { id: string; company_name: string };
  issue_date: string;
  due_date: string;
  status: "DRAFT" | "SENT" | "PAID" | "OVERDUE";
  total_sek: string; currency: string;
}

const NEXT_STATUS: Record<string, string | null> = {
  DRAFT: "SENT", SENT: "PAID", OVERDUE: "PAID", PAID: null,
};

function StatusBadge({ status }: { status: string }) {
  const t = useTranslations("app.invoiceStatus");
  const cfg: Record<string, string> = {
    DRAFT:   "pill-draft",
    SENT:    "pill-sent",
    PAID:    "pill-paid",
    OVERDUE: "pill-overdue",
  };
  const key = cfg[status] ? status : "DRAFT";
  return <span className={cfg[key]}>{t(key)}</span>;
}

type Filter = "ALL" | "DRAFT" | "SENT" | "OVERDUE" | "PAID";

export default function InvoicesPage() {
  const tr = useTranslations();
  const tag = useIntlLocale();
  const fmt = (n: number) => formatWhole(n, tag);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading]   = useState(true);
  const [selected, setSelected] = useState<Invoice | null>(null);
  const [filter, setFilter] = useState<Filter>("ALL");
  const unit = useMoneyUnit();
  const [updating, setUpdating] = useState<string | null>(null);
  const [markingOverdue, setMarkingOverdue] = useState(false);
  const [exporting, setExporting] = useState(false);

  async function load() {
    try { const customer = new URLSearchParams(location.search).get("customer");
      setInvoices(await fetchAllPages((limit, offset) =>
        api.get<Invoice[]>(`/api/invoicing/invoices?limit=${limit}&offset=${offset}${customer ? `&customer_id=${customer}` : ""}`), 500)); }
    catch (e: unknown) { toast.error((e as Error).message); }
    finally { setLoading(false); }
  }

  useEffect(() => {
    load();
    const wanted = new URLSearchParams(location.search).get("status");
    if (wanted && wanted in NEXT_STATUS) setFilter(wanted as Filter);
  }, []);

  async function advanceStatus(inv: Invoice) {
    const next = NEXT_STATUS[inv.status];
    if (!next) return;
    setUpdating(inv.id);
    try {
      await api.patch(`/api/invoicing/invoices/${inv.id}/status`, { status: next });
      toast.success(tr("app.invoices.statusChanged", { number: inv.invoice_number, status: tr(`app.invoiceStatus.${next}`) }));
      await load();
    } catch (e: unknown) { toast.error((e as Error).message); }
    finally { setUpdating(null); }
  }

  async function handleExportExcel() {
    setExporting(true);
    try {
      const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
      await api.downloadBlob("/api/reports/excel/invoices", `invoices_${today}.xlsx`);
    } catch (e: unknown) { toast.error((e as Error).message); }
    finally { setExporting(false); }
  }

  async function handleMarkOverdue() {
    setMarkingOverdue(true);
    try {
      const res = await api.post<{ marked: number }>("/api/recurring/mark-overdue", {});
      toast.success(res.marked > 0 ? tr("app.invoices.markedOverdue", { count: res.marked }) : tr("app.invoices.nothingToUpdate"));
      if (res.marked > 0) await load();
    } catch (e: unknown) { toast.error((e as Error).message); }
    finally { setMarkingOverdue(false); }
  }

  const outstanding  = invoices.filter(i => i.status === "SENT" || i.status === "OVERDUE").reduce((s, i) => s + Number(i.total_sek), 0);
  const overdueAmt   = invoices.filter(i => i.status === "OVERDUE").reduce((s, i) => s + Number(i.total_sek), 0);
  const paidCount    = invoices.filter(i => i.status === "PAID").length;
  const overdueCount = invoices.filter(i => i.status === "OVERDUE").length;
  const draftCount   = invoices.filter(i => i.status === "DRAFT").length;

  const FILTERS: { key: Filter; label: string; count: number }[] = [
    { key: "ALL",     label: tr("app.common.all"), count: invoices.length },
    { key: "SENT",    label: tr("app.invoices.filter.SENT"), count: invoices.filter(i => i.status === "SENT").length },
    { key: "OVERDUE", label: tr("app.invoices.filter.OVERDUE"), count: overdueCount },
    { key: "DRAFT",   label: tr("app.invoices.filter.DRAFT"), count: draftCount },
    { key: "PAID",    label: tr("app.invoices.filter.PAID"), count: paidCount },
  ];

  const visible = filter === "ALL" ? invoices : invoices.filter(i => i.status === filter);

  return (
    <div className="space-y-6">

      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight vf-text-1">{tr("nav.invoices")}</h1>
          <p className="text-xs vf-text-m mt-0.5">{tr("app.invoices.totalCount", { count: invoices.length })}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleExportExcel}
            disabled={exporting}
            className="vf-btn-ghost text-xs disabled:opacity-50"
            title={tr("app.common.excelTitle")}
          >
            <FileDown className="h-3.5 w-3.5" />
            {exporting ? tr("app.common.exporting") : "Excel"}
          </button>
          <button
            onClick={handleMarkOverdue}
            disabled={markingOverdue}
            className="vf-btn-ghost text-xs disabled:opacity-50"
          >
            <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
            {markingOverdue ? tr("app.invoices.checking") : tr("app.invoices.flagOverdue")}
          </button>
          <Link href="/invoices/new" className="vf-btn text-xs">
            <Plus className="h-3.5 w-3.5" />{tr("console.create.newInvoice")}
          </Link>
        </div>
      </div>

      {/* ── KPI strip ───────────────────────────────────────────────────── */}
      <Stagger className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          {
            label: tr("app.dashboard.outstanding"), value: `${fmt(outstanding)} ${unit()}`,
            sub: tr("app.invoices.count", { count: invoices.filter(i => i.status === "SENT" || i.status === "OVERDUE").length }),
            icon: <TrendingUp className="h-4 w-4" />, col: "text-[var(--vf-brand-primary)] bg-[var(--vf-brand-primary-subtle)]",
          },
          {
            label: tr("app.invoices.filter.OVERDUE"), value: `${fmt(overdueAmt)} ${unit()}`,
            sub: overdueCount > 0 ? tr("app.invoices.needAction", { count: overdueCount }) : tr("app.invoices.allCurrent"),
            icon: <AlertTriangle className="h-4 w-4" />,
            col: overdueAmt > 0 ? "text-red-400 bg-red-500/10" : "text-emerald-400 bg-emerald-500/10",
          },
          {
            label: tr("app.invoices.filter.PAID"), value: String(paidCount),
            sub: tr("app.invoices.collected"),
            icon: <CheckCircle2 className="h-4 w-4" />, col: "text-emerald-400 bg-emerald-500/10",
          },
          {
            label: tr("app.invoices.filter.DRAFT"), value: String(draftCount),
            sub: tr("app.invoices.notSent"),
            icon: <Clock className="h-4 w-4" />, col: "text-slate-400 bg-slate-500/10",
          },
        ].map(({ label, value, sub, icon, col }) => (
          <StaggerItem key={label} className={cx("vf-section", styles.kpiCard)}>
            <div className={cn("inline-flex h-9 w-9 items-center justify-center rounded-xl mb-3", col)}>{icon}</div>
            <p className="text-[10px] font-semibold vf-text-m uppercase tracking-wide mb-1">{label}</p>
            <p className="text-xl font-bold tabular-nums vf-text-1">{value}</p>
            {sub && <p className="text-[11px] vf-text-m mt-0.5">{sub}</p>}
          </StaggerItem>
        ))}
      </Stagger>

      {/* ── Filter tabs ──────────────────────────────────────────────────── */}
      <div className={styles.filterBar}>
        {FILTERS.map(({ key, label, count }) => (
          <button
            key={key}
            onClick={() => setFilter(key)}
            className={cx(styles.filterTab, filter === key && styles.filterTabActive)}
          >
            {label}
            <span className={cx(styles.filterCount, filter === key && styles.filterCountActive)}>{count}</span>
          </button>
        ))}
      </div>

      {/* ── Invoice list — ContentPanel (shadcn Table + detail Sheet) ─────── */}
      {!loading && visible.length === 0 ? (
        <EmptyState
          illustration={<EmptyInvoices />}
          title={tr(`app.invoices.empty.${filter}`)}
          description={filter === "ALL" ? tr("app.invoices.emptyText") : tr("app.invoices.tryFilter")}
          action={filter === "ALL" ? (
            <Link href="/invoices/new" className="inline-flex vf-btn text-xs">
              <Plus className="h-3.5 w-3.5" />{tr("console.create.newInvoice")}
            </Link>
          ) : undefined}
        />
      ) : (
        <div className="vf-section overflow-hidden rounded-xl p-0">
          <ContentPanel<Invoice>
            hideHeader
            title={tr("nav.invoices")}
            rows={visible}
            loading={loading}
            getRowId={(i) => i.id}
            columns={[
              { key: "invoice_number", className: "hidden sm:table-cell", header: tr("app.invoices.number"), render: (i) => <span className="font-mono font-semibold text-foreground">{i.invoice_number}</span> },
              { key: "customer", header: tr("app.common.customer"), render: (i) => <>{i.customer.company_name}<span className="block font-mono text-xs text-muted-foreground sm:hidden">{i.invoice_number}</span></> },
              { key: "due_date", className: "hidden sm:table-cell", header: tr("app.invoices.due"), render: (i) => formatDay(i.due_date, tag) },
              { key: "status", header: tr("app.common.status"), render: (i) => <StatusBadge status={i.status} /> },
              { key: "total_sek", header: tr("app.common.amount"), className: "text-right", render: (i) => <span className="whitespace-nowrap tabular-nums font-semibold">{fmt(Number(i.total_sek))} {unit(i.currency)}</span> },
            ]}
            selected={selected}
            onSelect={setSelected}
            detailTitle={(i) => i.invoice_number}
            detailDescription={(i) => i.customer.company_name}
            renderDetail={(i) => {
              const nextStatus = NEXT_STATUS[i.status];
              const isDraft = i.status === "DRAFT";
              return (
                <div className="space-y-4">
                  <dl className="divide-y">
                    {([
                      [tr("app.common.customer"), i.customer.company_name],
                      [tr("app.invoices.issueDate"), formatDay(i.issue_date, tag)],
                      [tr("app.invoices.dueDate"), formatDay(i.due_date, tag)],
                      [tr("app.common.amount"), `${fmt(Number(i.total_sek))} ${unit(i.currency)}`],
                    ] as [string, string][]).map(([label, val]) => (
                      <div key={label} className="grid grid-cols-3 gap-2 py-2.5">
                        <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
                        <dd className="col-span-2 text-sm text-foreground">{val}</dd>
                      </div>
                    ))}
                    <div className="grid grid-cols-3 gap-2 py-2.5">
                      <dt className="text-xs font-medium text-muted-foreground">{tr("app.common.status")}</dt>
                      <dd className="col-span-2"><StatusBadge status={i.status} /></dd>
                    </div>
                  </dl>
                  <div className="flex flex-wrap gap-2">
                    {nextStatus && (
                      <button
                        onClick={() => { setSelected(null); advanceStatus(i); }}
                        disabled={updating === i.id}
                        className="vf-btn text-xs disabled:opacity-50"
                      >
                        {isDraft ? <Send className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3" />}
                        {isDraft ? tr("app.invoices.send") : tr("app.invoices.markPaid")}
                      </button>
                    )}
                    <button
                      onClick={() => api.downloadBlob(`/api/invoicing/invoices/${i.id}/pdf`, `${i.invoice_number}.pdf`).catch(() => {})}
                      className="vf-btn-secondary text-xs"
                    >
                      <FileText className="h-3 w-3" />PDF
                    </button>
                    <Link href={`/invoices/${i.id}`} className="vf-btn-ghost text-xs">
                      {tr("app.invoices.openInvoice")} <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
              );
            }}
          />
        </div>
      )}
    </div>
  );
}
