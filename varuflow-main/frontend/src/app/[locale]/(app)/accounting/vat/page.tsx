"use client";

/**
 * VAT Return Filing
 *
 * Supports SE (Skatteverket momsdeklaration), NO (Mva-melding), AE (UAE FTA).
 * New capabilities: PDF export, period locking, filing status tracking, audit trail.
 */
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { RoleGuard } from "@/components/app/RoleContext";
import { Download, FileText, ReceiptText, Lock, CheckCircle2, Clock, AlertCircle, ChevronRight, ChevronDown, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useIntlLocale } from "@/hooks/useIntlLocale";
import { formatDay } from "@/lib/intl-format";
import { api } from "@/lib/api-client";
import { isPlanGateError, PlanGateBlock } from "@/components/ui/PlanGate";

// ─── Types ─────────────────────────────────────────────────────────────────

interface VatBox     { label: string; description: string; amount: string; }
interface VatReturn  { country: string; from_date: string; to_date: string; boxes: VatBox[]; net_vat_payable: string; }
interface VatPeriod  { id: string; country: string; from_date: string; to_date: string; status: string; net_vat_payable: string; filed_at: string | null; reference: string | null; }
interface AuditLine  { id: string; source: string; date: string; reference: string; taxable_amount: string; vat_amount: string; tax_rate: string | null; }
interface AuditTrail { invoices: AuditLine[]; expenses: AuditLine[]; total_output_vat: string; total_input_vat: string; }

type Country = "SE" | "NO" | "AE";

// ─── Helpers ────────────────────────────────────────────────────────────────

const money = (n: string | number, tag: string) =>
  Number(n).toLocaleString(tag, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const CUR_YEAR = new Date().getFullYear();
const YEARS = [CUR_YEAR, CUR_YEAR - 1, CUR_YEAR - 2];

const FLAGS: Record<Country, string> = { SE: "🇸🇪", NO: "🇳🇴", AE: "🇦🇪" };

// Boxes whose text is translated (app.vat.box.*). The API sends the text in
// English; a box that is not listed here keeps the API's own text.
const KNOWN_BOXES: Record<Country, string[]> = {
  SE: ["05", "10", "11", "12", "48", "49"],
  NO: ["3001", "3002", "3003", "3020", "3510", "3700"],
  AE: ["1a", "1b", "2", "3", "10a", "12"],
};

const QUARTERS = [
  { label: "Q1", n: 1, from: "-01-01", to: "-03-31" },
  { label: "Q2", n: 2, from: "-04-01", to: "-06-30" },
  { label: "Q3", n: 3, from: "-07-01", to: "-09-30" },
  { label: "Q4", n: 4, from: "-10-01", to: "-12-31" },
];

// ─── Audit trail ────────────────────────────────────────────────────────────

function AuditSection({ from, to, country }: { from: string; to: string; country: Country }) {
  const t = useTranslations();
  const tag = useIntlLocale();
  const fmt = (n: string | number) => money(n, tag);
  const [open, setOpen] = useState(false);
  const [trail, setTrail] = useState<AuditTrail | null>(null);
  const [loading, setLoading] = useState(false);

  async function toggle() {
    if (open) { setOpen(false); return; }
    setOpen(true);
    if (trail) return;
    setLoading(true);
    try {
      const d = await api.get<AuditTrail>(
        `/api/accounting/vat-return/audit-trail?from=${from}&to=${to}&country=${country}`
      );
      setTrail(d);
    } catch {
      toast.error(t("app.vat.trailFailed"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="vf-section overflow-hidden">
      <button onClick={toggle} className="w-full flex items-center justify-between px-5 py-3 hover:bg-white/5 transition-colors">
        <p className="text-sm font-medium vf-text-1">{t("app.vat.trailTitle")}</p>
        {open ? <ChevronDown className="w-4 h-4 vf-text-m" /> : <ChevronRight className="w-4 h-4 vf-text-m" />}
      </button>
      {open && (
        <div className="border-t border-white/10 p-4 space-y-4">
          {loading && <div className="flex justify-center py-4"><Loader2 className="w-4 h-4 animate-spin vf-text-m" /></div>}
          {trail && (
            <>
              <div className="flex gap-6 text-xs vf-text-m">
                <span>{t.rich("app.vat.outputVat", {
                  amount: fmt(trail.total_output_vat),
                  value: (chunks) => <span className="font-semibold text-amber-300">{chunks}</span>,
                })}</span>
                <span>{t.rich("app.vat.inputVatValue", {
                  amount: fmt(trail.total_input_vat),
                  value: (chunks) => <span className="font-semibold text-emerald-400">{chunks}</span>,
                })}</span>
              </div>
              {trail.invoices.length > 0 && (
                <div>
                  <p className="text-xs vf-text-m uppercase tracking-wide mb-2">{t("app.vat.invoiceLines", { count: trail.invoices.length })}</p>
                  <div className="border border-white/10 rounded-xl text-xs max-h-56 overflow-y-auto">
                    <div className="grid grid-cols-4 px-3 py-1.5 vf-text-m font-medium border-b border-white/10 sticky top-0 bg-[var(--vf-bg-elevated)]">
                      <span>{t("app.common.date")}</span><span>{t("app.vat.reference")}</span><span className="text-right">{t("app.vat.taxable")}</span><span className="text-right">{t("app.common.vat")}</span>
                    </div>
                    {trail.invoices.map((l) => (
                      <div key={l.id} className="grid grid-cols-4 px-3 py-1.5 border-b border-white/5 last:border-0">
                        <span className="vf-text-m">{formatDay(l.date, tag)}</span>
                        <span className="vf-text-1 truncate">{l.reference}{l.tax_rate ? ` (${l.tax_rate}%)` : ""}</span>
                        <span className="text-right font-mono">{fmt(l.taxable_amount)}</span>
                        <span className="text-right font-mono text-amber-300">{fmt(l.vat_amount)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {trail.expenses.length > 0 && (
                <div>
                  <p className="text-xs vf-text-m uppercase tracking-wide mb-2">{t("app.vat.expenses", { count: trail.expenses.length })}</p>
                  <div className="border border-white/10 rounded-xl text-xs max-h-56 overflow-y-auto">
                    <div className="grid grid-cols-4 px-3 py-1.5 vf-text-m font-medium border-b border-white/10 sticky top-0 bg-[var(--vf-bg-elevated)]">
                      <span>{t("app.common.date")}</span><span>{t("app.common.description")}</span><span className="text-right">{t("app.vat.gross")}</span><span className="text-right">{t("app.vat.inputVat")}</span>
                    </div>
                    {trail.expenses.map((l) => (
                      <div key={l.id} className="grid grid-cols-4 px-3 py-1.5 border-b border-white/5 last:border-0">
                        <span className="vf-text-m">{formatDay(l.date, tag)}</span>
                        <span className="vf-text-1 truncate">{l.reference}</span>
                        <span className="text-right font-mono">{fmt(l.taxable_amount)}</span>
                        <span className="text-right font-mono text-emerald-400">{fmt(l.vat_amount)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Page ───────────────────────────────────────────────────────────────────

function VatReturnPageInner() {
  const t = useTranslations();
  const tag = useIntlLocale();
  const fmt = (n: string | number) => money(n, tag);
  const day = (iso: string) => formatDay(iso, tag);
  const [country, setCountry] = useState<Country>("SE");
  const [year, setYear] = useState(CUR_YEAR);
  const [selectedQ, setSelectedQ] = useState("Q1");
  const [useCustom, setUseCustom] = useState(false);
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");

  const [result, setResult] = useState<VatReturn | null>(null);
  const [loading, setLoading] = useState(false);
  const [periods, setPeriods] = useState<VatPeriod[]>([]);
  const [lockLoading, setLockLoading] = useState(false);
  const [fileModalId, setFileModalId] = useState<string | null>(null);
  const [fileRef, setFileRef] = useState("");
  const [fileSaving, setFileSaving] = useState(false);

  const [planBlocked, setPlanBlocked] = useState<{ module: string; currentPlan: string } | null>(null);

  function getRange(): [string, string] {
    if (useCustom) return [customFrom, customTo];
    const q = QUARTERS.find((qq) => qq.label === selectedQ)!;
    return [`${year}${q.from}`, `${year}${q.to}`];
  }

  const [from, to] = getRange();

  const run = useCallback(async () => {
    if (!from || !to) return;
    setLoading(true);
    try {
      const data = await api.get<VatReturn>(
        `/api/accounting/vat-return?from=${from}&to=${to}&country=${country}&format=json`
      );
      setResult(data);
    } catch (err) {
      if (isPlanGateError(err)) {
        setPlanBlocked({ module: (err as any).module ?? "finance", currentPlan: (err as any).currentPlan ?? "FREE" });
        return;
      }
      toast.error(err instanceof Error ? err.message : t("app.vat.calcFailed"));
    } finally {
      setLoading(false);
    }
  }, [from, to, country, t]);

  const loadPeriods = useCallback(async () => {
    try {
      const p = await api.get<VatPeriod[]>(`/api/accounting/vat-return/periods?country=${country}`);
      setPeriods(p);
    } catch { /* silent */ }
  }, [country]);

  useEffect(() => { run(); loadPeriods(); }, [run, loadPeriods]);

  const downloadXml = () =>
    api.downloadBlob(`/api/accounting/vat-return?from=${from}&to=${to}&country=${country}&format=xml`, `vat-${from}-${to}.xml`).catch(() => {});

  const downloadPdf = () =>
    api.downloadBlob(`/api/accounting/vat-return/pdf?from=${from}&to=${to}&country=${country}`, `vat-${from}-${to}.pdf`).catch(() => {});

  async function lockPeriod() {
    setLockLoading(true);
    try {
      await api.post("/api/accounting/vat-return/periods", { country, from_date: from, to_date: to });
      toast.success(t("app.vat.locked"));
      await loadPeriods();
    } catch {
      toast.error(t("app.vat.lockFailed"));
    } finally {
      setLockLoading(false);
    }
  }

  async function filePeriod(id: string) {
    setFileSaving(true);
    try {
      await api.patch(`/api/accounting/vat-return/periods/${id}/file`, { reference: fileRef || null });
      toast.success(t("app.vat.markedFiled"));
      setFileModalId(null);
      setFileRef("");
      await loadPeriods();
    } catch {
      toast.error(t("app.vat.updateFailed"));
    } finally {
      setFileSaving(false);
    }
  }

  const countryName = t(`app.vat.countryName.${country}`);
  const boxNumber = (box: VatBox) => box.label.split(" ").pop() ?? box.label;
  const boxText = (box: VatBox) =>
    KNOWN_BOXES[country].includes(boxNumber(box)) ? t(`app.vat.box.${country}_${boxNumber(box)}`) : box.description;
  const boxLabel = (box: VatBox) =>
    box.label.startsWith("Box ") ? t("app.vat.boxLabel", { number: boxNumber(box) }) : box.label;
  const alreadyLocked = periods.some((p) => p.from_date === from && p.to_date === to);

  if (planBlocked) return <PlanGateBlock module={planBlocked.module} currentPlan={planBlocked.currentPlan} featureName={t("app.vat.featureName")} />;

  return (
    <>
      {/* Header */}
      <div className="flex items-center gap-3">
        <ReceiptText className="w-6 h-6 text-indigo-400" />
        <div>
          <h1 className="text-xl font-bold vf-text-1">{t("nav.vatReturn")}</h1>
          <p className="text-xs vf-text-m mt-0.5">{FLAGS[country]} {countryName} · {t(`app.vat.freq.${country}`)}</p>
        </div>
      </div>

      {/* Selector panel */}
      <div className="vf-section p-5 space-y-4">
        {/* Country */}
        <div className="flex gap-2">
          {(["SE", "NO", "AE"] as Country[]).map((c) => (
            <button key={c} onClick={() => { setCountry(c); setResult(null); }}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium transition-colors ${
                country === c
                  ? "bg-indigo-500/20 text-indigo-300 border border-indigo-500/40"
                  : "vf-section border border-white/10 vf-text-m hover:vf-text-1"
              }`}>
              <span>{FLAGS[c]}</span><span>{c}</span>
            </button>
          ))}
        </div>

        {/* Quarter / custom */}
        <div>
          <div className="flex gap-2 flex-wrap mb-3">
            {QUARTERS.map((q) => (
              <button key={q.label} onClick={() => { setUseCustom(false); setSelectedQ(q.label); }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  !useCustom && selectedQ === q.label
                    ? "bg-indigo-500/20 text-indigo-300"
                    : "vf-section vf-text-m hover:vf-text-1"
                }`}>
                {t("app.common.quarterShort", { n: q.n })} {year}
              </button>
            ))}
            <button onClick={() => setUseCustom(true)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                useCustom ? "bg-indigo-500/20 text-indigo-300" : "vf-section vf-text-m hover:vf-text-1"
              }`}>
              {t("app.common.custom")}
            </button>
          </div>
          <div className="flex items-end gap-3 flex-wrap">
            {!useCustom && (
              <div>
                <label className="text-xs vf-text-m block mb-1">{t("app.common.year")}</label>
                <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="vf-input text-sm">
                  {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
                </select>
              </div>
            )}
            {useCustom && (
              <>
                <div>
                  <label className="text-xs vf-text-m block mb-1">{t("app.common.from")}</label>
                  <input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className="vf-input text-sm" />
                </div>
                <div>
                  <label className="text-xs vf-text-m block mb-1">{t("app.common.to")}</label>
                  <input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} className="vf-input text-sm" />
                </div>
              </>
            )}
            <button onClick={run} disabled={loading} className="vf-btn text-sm px-5 py-2 flex items-center gap-1.5">
              {loading ? <><Loader2 className="w-3 h-3 animate-spin" /> {t("app.vat.calculating")}</> : t("app.vat.generate")}
            </button>
          </div>
          {from && to && <p className="text-xs vf-text-m mt-2">{t("app.vat.period", { from: day(from), to: day(to) })}</p>}
        </div>
      </div>

      {/* Disclaimer */}
      <div className="flex items-start gap-2 rounded-lg px-4 py-3 bg-amber-500/10 border border-amber-500/20">
        <AlertCircle className="w-4 h-4 text-amber-400 mt-0.5 flex-shrink-0" />
        <p className="text-xs text-amber-300/80">
          {t("app.vat.disclaimer")}
        </p>
      </div>

      {result && !loading && (
        <>
          {/* Net VAT banner */}
          <div className={`flex items-center justify-between rounded-xl px-5 py-4 ${
            Number(result.net_vat_payable) >= 0 ? "bg-amber-500/15 border border-amber-500/25" : "bg-emerald-500/15 border border-emerald-500/25"
          }`}>
            <div>
              <p className="text-xs vf-text-m">{day(result.from_date)} – {day(result.to_date)}</p>
              <p className="text-sm font-bold vf-text-1 mt-0.5">
                {Number(result.net_vat_payable) >= 0 ? t("app.vat.payable") : t("app.vat.refund")}
              </p>
            </div>
            <div className="flex items-center gap-4">
              <span className={`text-2xl font-bold font-mono ${
                Number(result.net_vat_payable) >= 0 ? "text-amber-300" : "text-emerald-400"
              }`}>
                {fmt(Math.abs(Number(result.net_vat_payable)))}
              </span>
              {!alreadyLocked ? (
                <button onClick={lockPeriod} disabled={lockLoading}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/20 text-xs vf-text-m hover:vf-text-1 transition-colors disabled:opacity-50">
                  <Lock className="w-3 h-3" />
                  {lockLoading ? t("app.common.saving") : t("app.vat.lockPeriod")}
                </button>
              ) : (
                <span className="flex items-center gap-1 text-xs text-emerald-400">
                  <CheckCircle2 className="w-3 h-3" /> {t("app.vat.saved")}
                </span>
              )}
            </div>
          </div>

          {/* Box breakdown */}
          <div className="vf-section overflow-hidden">
            <div className="px-5 py-3 border-b border-white/10">
              <p className="text-sm font-semibold vf-text-1">{t("app.vat.breakdown", { country: countryName })}</p>
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs vf-text-m border-b border-white/10">
                  <th className="text-left px-5 py-2 font-medium w-24">{t("app.vat.boxHeader")}</th>
                  <th className="text-left px-5 py-2 font-medium">{t("app.common.description")}</th>
                  <th className="text-right px-5 py-2 font-medium">{t("app.common.amount")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {result.boxes.map((box) => {
                  const isNet = box.label.includes("49") || box.label.includes("3700") || box.label === "12";
                  const n = Number(box.amount);
                  return (
                    <tr key={box.label} className={`${isNet ? "border-t border-white/20 bg-white/5" : "hover:bg-white/3"} transition-colors`}>
                      <td className={`px-5 py-3 font-mono text-xs ${isNet ? "font-bold vf-text-1" : "vf-text-m"}`}>{boxLabel(box)}</td>
                      <td className={`px-5 py-3 ${isNet ? "font-bold vf-text-1" : "vf-text-m"}`}>{boxText(box)}</td>
                      <td className={`px-5 py-3 text-right font-mono tabular-nums ${
                        isNet
                          ? n > 0 ? "font-bold text-amber-300" : "font-bold text-emerald-400"
                          : "vf-text-1"
                      }`}>
                        {fmt(box.amount)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Export actions */}
          <div className="flex gap-2">
            <button onClick={downloadXml} className="vf-btn text-xs px-4 py-2 flex items-center gap-1.5">
              <FileText className="w-4 h-4" /> {t("app.vat.downloadXml")}
            </button>
            <button onClick={downloadPdf} className="vf-btn text-xs px-4 py-2 flex items-center gap-1.5">
              <Download className="w-4 h-4" /> {t("app.vat.downloadPdf")}
            </button>
          </div>

          {/* Audit trail */}
          <AuditSection from={from} to={to} country={country} />
        </>
      )}

      {/* Filing history */}
      {periods.length > 0 && (
        <div className="vf-section overflow-hidden">
          <div className="px-5 py-3 border-b border-white/10">
            <p className="text-sm font-semibold vf-text-1">{t("app.vat.history", { country })}</p>
          </div>
          <div className="divide-y divide-white/5">
            {periods.map((p) => (
              <div key={p.id} className="flex items-center justify-between px-5 py-3 flex-wrap gap-2">
                <div>
                  <p className="text-sm vf-text-1">{day(p.from_date)} – {day(p.to_date)}</p>
                  {p.reference && <p className="text-xs vf-text-m">{t("app.vat.ref", { reference: p.reference })}</p>}
                  {p.filed_at && <p className="text-xs vf-text-m">{t("app.vat.filedOn", { date: day(p.filed_at) })}</p>}
                </div>
                <div className="flex items-center gap-3">
                  <span className={`flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded ${
                    p.status === "FILED" ? "bg-emerald-500/20 text-emerald-400" : "bg-amber-500/20 text-amber-300"
                  }`}>
                    {p.status === "FILED"
                      ? <><CheckCircle2 className="w-3 h-3" /> {t("app.vat.filed")}</>
                      : <><Clock className="w-3 h-3" /> {t("app.vat.unfiled")}</>
                    }
                  </span>
                  <span className={`font-mono text-sm font-semibold ${
                    Number(p.net_vat_payable) > 0 ? "text-amber-300" : "text-emerald-400"
                  }`}>
                    {fmt(p.net_vat_payable)}
                  </span>
                  {p.status === "UNFILED" && (
                    <button
                      onClick={() => { setFileModalId(p.id); setFileRef(""); }}
                      className="text-xs px-2 py-1 rounded border border-white/15 vf-text-m hover:vf-text-1 transition-colors"
                    >
                      {t("app.vat.markFiled")}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* File confirmation modal */}
      {fileModalId && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="vf-section rounded-2xl w-full max-w-sm p-5 space-y-4">
            <p className="text-sm font-semibold vf-text-1">{t("app.vat.markFiledTitle")}</p>
            <div>
              <label className="text-xs vf-text-m block mb-1">{t("app.vat.referenceLabel")}</label>
              <input autoFocus type="text" value={fileRef} onChange={(e) => setFileRef(e.target.value)}
                placeholder={t("app.vat.referencePlaceholder")} className="vf-input text-sm w-full" />
            </div>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setFileModalId(null)} className="vf-btn-ghost text-xs px-4 py-2">{t("common.cancel")}</button>
              <button onClick={() => filePeriod(fileModalId!)} disabled={fileSaving}
                className="vf-btn text-xs px-4 py-2 disabled:opacity-50">
                {fileSaving ? t("app.common.saving") : t("app.vat.confirmFiled")}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default function VatReturnPage() {
  return (
    <RoleGuard minRole="ADMIN">
      <VatReturnPageInner />
    </RoleGuard>
  );
}
