"use client";
import { useEffect, useState, useCallback } from "react";
import { useTranslations } from "next-intl";
import { BarChart3, Download, FileText, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { api } from "@/lib/api-client";
import { toast } from "sonner";
import { useIntlLocale } from "@/hooks/useIntlLocale";
import { formatPercent, formatPeriod, formatWhole } from "@/lib/intl-format";

// ── Types ─────────────────────────────────────────────────────────────────────

interface PeriodSlice {
  from_date: string; to_date: string; label: string;
  revenue: number; cogs: number; gross_profit: number; gross_margin_pct: number;
  operating_expenses: number; staff_costs: number; ebitda: number; net_profit: number;
}
interface MonthPoint { month: string; revenue: number; expenses: number; profit: number; }
interface PnLData { current: PeriodSlice; previous: PeriodSlice | null; monthly_series: MonthPoint[]; }

type PeriodType = "month" | "quarter" | "year" | "custom";
const PERIOD_KEYS: Record<PeriodType, string> = {
  month: "app.common.month", quarter: "app.common.quarter", year: "app.common.year", custom: "app.common.custom",
};
const CUR_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: 5 }, (_, i) => CUR_YEAR - i);

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtK(n: number, tag: string) {
  const oneDecimal = (v: number) =>
    v.toLocaleString(tag, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  if (Math.abs(n) >= 1_000_000) return `${oneDecimal(n / 1_000_000)}M`;
  if (Math.abs(n) >= 1_000) return `${oneDecimal(n / 1_000)}k`;
  return formatWhole(n, tag);
}
function delta(cur: number, prev: number) {
  if (!prev) return null;
  return ((cur - prev) / Math.abs(prev)) * 100;
}
function DeltaBadge({ cur, prev }: { cur: number; prev: number | undefined }) {
  const tag = useIntlLocale();
  if (prev === undefined) return null;
  const d = delta(cur, prev);
  if (d === null) return null;
  const pos = cur >= prev;
  const Icon = Math.abs(d) < 0.05 ? Minus : pos ? TrendingUp : TrendingDown;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-medium ${pos ? "text-green-600" : "text-red-500"}`}>
      <Icon size={11} />
      {formatPercent(Math.abs(d), tag, 1)}
    </span>
  );
}

// ── Chart ─────────────────────────────────────────────────────────────────────

function MonthlyChart({ series }: { series: MonthPoint[] }) {
  const t = useTranslations();
  const tag = useIntlLocale();
  const maxVal = Math.max(...series.flatMap(p => [p.revenue, p.expenses]), 1);
  return (
    <div className="space-y-1">
      <div className="flex items-end gap-1.5 h-40">
        {series.map((p) => {
          const revH = Math.max((p.revenue / maxVal) * 140, 2);
          const expH = Math.max((p.expenses / maxVal) * 140, 2);
          const profitPositive = p.profit >= 0;
          return (
            <div key={p.month} className="flex-1 flex items-end gap-0.5 group relative">
              {/* Tooltip */}
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover:block z-10 bg-gray-900 text-white text-[10px] rounded px-2 py-1 whitespace-nowrap shadow">
                <div>{p.month}</div>
                <div className="text-blue-300">{t("app.pnl.tipRevenue", { amount: fmtK(p.revenue, tag) })}</div>
                <div className="text-red-300">{t("app.pnl.tipExpenses", { amount: fmtK(p.expenses, tag) })}</div>
                <div className={profitPositive ? "text-green-300" : "text-orange-300"}>
                  {profitPositive ? "+" : ""}{fmtK(p.profit, tag)}
                </div>
              </div>
              <div className="flex-1 bg-blue-400 rounded-t" style={{ height: revH }} />
              <div className="flex-1 bg-red-300 rounded-t" style={{ height: expH }} />
            </div>
          );
        })}
      </div>
      <div className="flex gap-1.5">
        {series.map((p) => (
          <div key={p.month} className="flex-1 text-center text-[9px] text-gray-400">
            {p.month.slice(5)}
          </div>
        ))}
      </div>
      <div className="flex items-center gap-4 pt-1 text-xs text-gray-500">
        <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-2.5 rounded-sm bg-blue-400" />{t("app.pnl.revenue")}</span>
        <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-2.5 rounded-sm bg-red-300" />{t("app.pnl.expenses")}</span>
      </div>
    </div>
  );
}

// ── KPI Card ──────────────────────────────────────────────────────────────────

function KpiCard({ label, value, prev, sub, highlight }: {
  label: string; value: number; prev?: number; sub?: string; highlight?: "green" | "red" | "neutral";
}) {
  const tag = useIntlLocale();
  const color = highlight === "green" ? "text-green-600" : highlight === "red" ? "text-red-500" : "text-[var(--vf-text-primary)]";
  return (
    <div className="bg-white border rounded-xl p-4 space-y-1">
      <p className="text-xs font-medium text-gray-400 uppercase tracking-wide">{label}</p>
      <p className={`text-2xl font-bold ${color}`}>{formatWhole(value, tag)}</p>
      {sub && <p className="text-xs text-gray-400">{sub}</p>}
      {prev !== undefined && <DeltaBadge cur={value} prev={prev} />}
    </div>
  );
}

// ── Waterfall row ─────────────────────────────────────────────────────────────

function WfRow({ label, value, indent, bold, separator, color }: {
  label: string; value: number; indent?: boolean; bold?: boolean; separator?: boolean; color?: string;
}) {
  const tag = useIntlLocale();
  return (
    <tr className={separator ? "border-t-2 border-[var(--vf-brand-primary)]" : ""}>
      <td className={`py-2 text-sm ${bold ? "font-semibold" : "text-gray-600"} ${indent ? "pl-6" : ""}`}>{label}</td>
      <td className={`py-2 text-right font-mono text-sm ${bold ? "font-semibold" : ""} ${color || (value < 0 ? "text-red-500" : "")}`}>
        {value < 0 ? `(${formatWhole(Math.abs(value), tag)})` : formatWhole(value, tag)} SEK
      </td>
    </tr>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function PnLPage() {
  const t = useTranslations();
  const tag = useIntlLocale();
  const months = Array.from({ length: 12 }, (_, i) =>
    new Date(2024, i, 1).toLocaleDateString(tag, { month: "short" }));
  const [data, setData] = useState<PnLData | null>(null);
  const [loading, setLoading] = useState(true);
  const [periodType, setPeriodType] = useState<PeriodType>("month");
  const [year, setYear] = useState(CUR_YEAR);
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [quarter, setQuarter] = useState(Math.ceil((new Date().getMonth() + 1) / 3));
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const buildParams = useCallback(() => {
    const p = new URLSearchParams({ period: periodType, year: String(year) });
    if (periodType === "month") p.set("month", String(month));
    if (periodType === "quarter") p.set("quarter", String(quarter));
    if (periodType === "custom") { p.set("from_date", fromDate); p.set("to_date", toDate); }
    return p.toString();
  }, [periodType, year, month, quarter, fromDate, toDate]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await api.get<PnLData>(`/api/reports/pnl?${buildParams()}`);
      setData(d);
    } catch { toast.error(t("app.pnl.loadFailed")); }
    finally { setLoading(false); }
  }, [buildParams, t]);

  useEffect(() => { load(); }, [load]);

  function exportPdf() {
    api.downloadBlob(`/api/reports/pnl/pdf?${buildParams()}`, "profit-and-loss.pdf").catch(() => {});
  }
  function exportCsv() {
    api.downloadBlob(`/api/reports/pnl/csv?${buildParams()}`, "profit-and-loss.csv").catch(() => {});
  }

  const cur = data?.current;
  const prev = data?.previous;

  return (
    <div className="p-6 space-y-6 max-w-5xl">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <BarChart3 size={22} className="text-[var(--vf-text-primary)]" />
          <div>
            <h1 className="text-xl font-bold text-[var(--vf-text-primary)]">{t("app.pnl.title")}</h1>
            {cur && <p className="text-sm text-gray-400 mt-0.5">{formatPeriod(cur.from_date, cur.to_date, tag)}</p>}
          </div>
        </div>
        <div className="flex gap-2">
          <button onClick={exportCsv} className="flex items-center gap-1.5 px-3 py-1.5 border rounded text-sm hover:bg-gray-50">
            <FileText size={13} /> CSV
          </button>
          <button onClick={exportPdf} className="flex items-center gap-1.5 px-3 py-1.5 border rounded text-sm hover:bg-gray-50">
            <Download size={13} /> PDF
          </button>
        </div>
      </div>

      {/* Period selector */}
      <div className="bg-white border rounded-xl p-4 space-y-3">
        <div className="flex gap-1">
          {(["month","quarter","year","custom"] as PeriodType[]).map((type) => (
            <button key={type} onClick={() => setPeriodType(type)}
              className={`px-3 py-1.5 rounded text-sm font-medium capitalize transition-colors ${periodType === type ? "bg-[var(--vf-brand-primary)] text-white" : "text-gray-600 hover:bg-gray-100"}`}>
              {t(PERIOD_KEYS[type])}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-3 items-end">
          {periodType !== "custom" && (
            <div>
              <label className="block text-xs text-gray-400 mb-1">{t("app.common.year")}</label>
              <select value={year} onChange={e => setYear(Number(e.target.value))}
                className="border rounded px-2 py-1.5 text-sm focus:outline-none">
                {YEARS.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
          )}
          {periodType === "month" && (
            <div>
              <label className="block text-xs text-gray-400 mb-1">{t("app.common.month")}</label>
              <select value={month} onChange={e => setMonth(Number(e.target.value))}
                className="border rounded px-2 py-1.5 text-sm focus:outline-none">
                {months.map((m, i) => <option key={i+1} value={i+1}>{m}</option>)}
              </select>
            </div>
          )}
          {periodType === "quarter" && (
            <div>
              <label className="block text-xs text-gray-400 mb-1">{t("app.common.quarter")}</label>
              <select value={quarter} onChange={e => setQuarter(Number(e.target.value))}
                className="border rounded px-2 py-1.5 text-sm focus:outline-none">
                {[1,2,3,4].map(q => <option key={q} value={q}>{t("app.common.quarterShort", { n: q })}</option>)}
              </select>
            </div>
          )}
          {periodType === "custom" && (
            <>
              <div>
                <label className="block text-xs text-gray-400 mb-1">{t("app.common.from")}</label>
                <input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)}
                  className="border rounded px-2 py-1.5 text-sm focus:outline-none" />
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">{t("app.common.to")}</label>
                <input type="date" value={toDate} onChange={e => setToDate(e.target.value)}
                  className="border rounded px-2 py-1.5 text-sm focus:outline-none" />
              </div>
            </>
          )}
          <button onClick={load} className="px-4 py-1.5 bg-[var(--vf-brand-primary)] text-white rounded text-sm hover:opacity-90">
            {loading ? t("app.pnl.loading") : t("app.pnl.apply")}
          </button>
        </div>
      </div>

      {loading && !data && (
        <div className="grid grid-cols-3 gap-4">
          {[1,2,3,4,5,6].map(i => <div key={i} className="h-24 rounded-xl bg-gray-100 animate-pulse" />)}
        </div>
      )}

      {cur && (
        <>
          {/* KPI grid */}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            <KpiCard label={t("app.pnl.revenue")} value={cur.revenue} prev={prev?.revenue} />
            <KpiCard label={t("app.pnl.cogs")} value={cur.cogs} prev={prev?.cogs} />
            <KpiCard
              label={t("app.pnl.grossProfit")}
              value={cur.gross_profit}
              prev={prev?.gross_profit}
              sub={t("app.pnl.marginPct", { pct: formatPercent(cur.gross_margin_pct, tag) })}
              highlight={cur.gross_profit >= 0 ? "green" : "red"}
            />
            <KpiCard label={t("app.pnl.opex")} value={cur.operating_expenses} prev={prev?.operating_expenses} />
            <KpiCard label={t("app.pnl.staffCosts")} value={cur.staff_costs} prev={prev?.staff_costs} />
            <KpiCard
              label={t("app.pnl.ebitdaNet")}
              value={cur.net_profit}
              prev={prev?.net_profit}
              highlight={cur.net_profit >= 0 ? "green" : "red"}
            />
          </div>

          {/* Comparison banner */}
          {prev && (
            <div className="bg-gray-50 border rounded-xl p-4">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">
                {t("app.pnl.vsPrevious", { period: formatPeriod(prev.from_date, prev.to_date, tag) })}
              </p>
              <div className="grid grid-cols-3 md:grid-cols-6 gap-4 text-center text-sm">
                {[
                  { l: t("app.pnl.revenue"), c: cur.revenue, p: prev.revenue },
                  { l: t("app.pnl.cogsShort"), c: cur.cogs, p: prev.cogs },
                  { l: t("app.pnl.grossProfit"), c: cur.gross_profit, p: prev.gross_profit },
                  { l: t("app.pnl.opexShort"), c: cur.operating_expenses, p: prev.operating_expenses },
                  { l: t("app.pnl.staffShort"), c: cur.staff_costs, p: prev.staff_costs },
                  { l: t("app.pnl.netProfit"), c: cur.net_profit, p: prev.net_profit },
                ].map(({ l, c, p }) => {
                  const d = delta(c, p);
                  const pos = c >= p;
                  return (
                    <div key={l}>
                      <p className="text-xs text-gray-400">{l}</p>
                      <p className="font-semibold">{fmtK(c, tag)}</p>
                      <p className={`text-xs ${pos ? "text-green-600" : "text-red-500"}`}>
                        {d !== null ? `${pos ? "+" : ""}${formatPercent(d, tag, 1)}` : "—"}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* P&L detail table */}
          <div className="bg-white border rounded-xl p-5">
            <p className="text-sm font-semibold text-gray-700 mb-4">{t("app.pnl.detail")}</p>
            <table className="w-full">
              <tbody>
                <WfRow label={t("app.pnl.revenue")} value={cur.revenue} bold />
                <WfRow label={t("app.pnl.cogsLong")} value={-cur.cogs} indent />
                <WfRow label={t("app.pnl.grossProfit")} value={cur.gross_profit} bold separator
                  color={cur.gross_profit >= 0 ? "text-green-600" : "text-red-500"} />
                <WfRow label={t("app.pnl.grossMargin", { pct: formatPercent(cur.gross_margin_pct, tag) })} value={0} indent
                  color="text-gray-400" />
                <WfRow label={t("app.pnl.opex")} value={-cur.operating_expenses} indent />
                <WfRow label={t("app.pnl.staffLong")} value={-cur.staff_costs} indent />
                <WfRow label={t("app.pnl.ebitda")} value={cur.ebitda} bold separator
                  color={cur.ebitda >= 0 ? "text-green-600" : "text-red-500"} />
                <WfRow label={t("app.pnl.netProfit")} value={cur.net_profit} bold separator
                  color={cur.net_profit >= 0 ? "text-green-600" : "text-red-500"} />
              </tbody>
            </table>
          </div>

          {/* 12-month chart */}
          {data.monthly_series.length > 0 && (
            <div className="bg-white border rounded-xl p-5">
              <p className="text-sm font-semibold text-gray-700 mb-4">{t("app.pnl.chartTitle")}</p>
              <MonthlyChart series={data.monthly_series} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
