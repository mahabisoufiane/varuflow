"use client";

import { api } from "@/lib/api-client";
import { Link } from "@/i18n/navigation";
import ContentPanel from "@/components/console/ContentPanel";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useIntlLocale } from "@/hooks/useIntlLocale";
import { formatDay, formatPercent } from "@/lib/intl-format";
import {
  Package, Pencil, Plus, Search, Upload, TrendingUp, X,
} from "lucide-react";
import styles from "./page.module.scss";

const VAT_MODULE: Record<string, keyof typeof styles> = { "25": "vat25", "12": "vat12", "0": "vat0" };

interface Product {
  id: string;
  name: string;
  sku: string;
  category: string | null;
  unit: string;
  purchase_price: string;
  sell_price: string;
  tax_rate: string;
  is_active: boolean;
}

interface Batch {
  id: string;
  product_id: string;
  warehouse_id: string;
  batch_number: string;
  expiry_date: string | null;
  quantity: number;
}

function margin(buy: string, sell: string) {
  const b = Number(buy); const s = Number(sell);
  if (s === 0) return null;
  return Math.round(((s - b) / s) * 100);
}

function VatBadge({ rate }: { rate: string }) {
  const tag = useIntlLocale();
  const n = Number(rate);
  return (
    <span className={styles[VAT_MODULE[String(n)] ?? "vat0"]}>{formatPercent(n, tag)}</span>
  );
}

function daysUntil(iso: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const d = new Date(iso);
  return Math.ceil((d.getTime() - today.getTime()) / 86_400_000);
}

function ExpiryBadge({ batch, tExpiry }: { batch: Batch; tExpiry: string }) {
  const t = useTranslations("app.products");
  const tag = useIntlLocale();
  if (!batch.expiry_date) {
    return (
      <span className={styles.expiryOk}>
        {batch.batch_number}
      </span>
    );
  }
  const left = daysUntil(batch.expiry_date);
  const toneClass: keyof typeof styles =
    left < 7
      ? "expirySoon"
      : left < 30
      ? "expiryWarning"
      : "expiryOk";
  return (
    <span
      title={t("expiryTitle", { label: tExpiry, date: formatDay(batch.expiry_date, tag), qty: batch.quantity })}
      className={styles[toneClass]}
    >
      {batch.batch_number} · {t("daysLeft", { n: left })}
    </span>
  );
}

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [batchesByProduct, setBatchesByProduct] = useState<Record<string, Batch>>({});
  const [selected, setSelected] = useState<Product | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const t = useTranslations();
  const tag = useIntlLocale();
  const money = (v: string) => Number(v).toLocaleString(tag, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  async function fetchProducts(q = "") {
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: "100", is_active: "true" });
      if (q) params.set("search", q);
      const data = await api.get<{ items: Product[]; total: number }>(`/api/inventory/products?${params}`);
      setProducts(data.items);
      setTotal(data.total);
    } catch (e: unknown) { toast.error((e as Error).message); }
    finally { setLoading(false); }
  }

  // Fetch every active batch in one call and index by product_id with
  // the earliest-expiring one kept (API already returns them FEFO-sorted
  // so the first match wins). Silent-fail for FREE plans that don't
  // surface the endpoint — inventory page should still render.
  async function fetchBatches() {
    try {
      const rows = await api.get<Batch[]>("/api/inventory/batches?only_active=true");
      const map: Record<string, Batch> = {};
      for (const b of rows) {
        if (!map[b.product_id]) map[b.product_id] = b;
      }
      setBatchesByProduct(map);
    } catch { /* optional enrichment */ }
  }

  // Server-side search (P1): the client-side `filtered` below only ever saw
  // the first 100 rows, so catalogs beyond that returned wrong results.
  // Debounce 300ms, then let the API's ?search= do the real filtering.
  useEffect(() => {
    const t = setTimeout(() => fetchProducts(search), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  useEffect(() => {
    // fetchProducts happens via the debounced search effect above (fires on
    // mount with the empty query) — only batches need a separate mount load.
    fetchBatches();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCSVImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    // Mirror backend hard limits so the user gets an instant, local error
    // instead of waiting for a 413/415 round-trip.
    const MAX_BYTES = 5 * 1024 * 1024; // 5 MB
    const ALLOWED_EXT = /\.csv$/i;
    if (!ALLOWED_EXT.test(file.name)) {
      toast.error(t("app.products.onlyCsv"));
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error(t("app.products.csvTooLarge"));
      if (fileRef.current) fileRef.current.value = "";
      return;
    }

    setImporting(true);
    try {
      const result = await api.upload<{
        created: number;
        updated: number;
        errors: string[];
        // Item 19 — AI auto-categorisation summary. Optional to stay
        // backward-compatible with older backends that omit the fields.
        auto_categorized?: number;
        needs_review?: number;
        ai_skipped?: boolean;
        ai_reason?: string | null;
      }>("/api/inventory/products/import", file);
      toast.success(t("inventory.import.success", { created: result.created, updated: result.updated }));
      // Surface AI categorisation outcome as a separate toast so the
      // merchant can tell apart the "rows I uploaded" number from the
      // "rows the AI touched" number.
      const autoCat = result.auto_categorized ?? 0;
      const review = result.needs_review ?? 0;
      if (result.ai_skipped) {
        if (result.ai_reason === "ai_not_configured") {
          toast(t("inventory.import.ai_not_configured"));
        } else {
          toast(t("inventory.import.ai_unavailable"));
        }
      } else if (autoCat > 0 || review > 0) {
        toast.success(
          t("app.products.aiCategorised", { count: autoCat }) +
            (review > 0 ? ` • ${t("app.products.aiReview", { count: review })}` : ""),
        );
      }
      fetchProducts();
    } catch (e: unknown) { toast.error((e as Error).message); }
    finally { setImporting(false); if (fileRef.current) fileRef.current.value = ""; }
  }

  // Live search
  const filtered = products.filter(p =>
    p.name.toLowerCase().includes(search.toLowerCase()) ||
    p.sku.toLowerCase().includes(search.toLowerCase()) ||
    (p.category ?? "").toLowerCase().includes(search.toLowerCase())
  );

  const avgMargin = products.length > 0
    ? Math.round(products.reduce((s, p) => {
        const m = margin(p.purchase_price, p.sell_price);
        return s + (m ?? 0);
      }, 0) / products.length)
    : 0;

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-gray-900">{t("console.tree.products")}</h1>
          <p className="text-xs text-gray-400 mt-0.5">{t("app.products.catalogCount", { count: total })}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={handleCSVImport} />
          <button
            disabled={importing}
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm font-medium text-gray-600 shadow-sm hover:bg-gray-50 transition-colors disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />{importing ? t("app.products.importing") : t("app.products.importCsv")}
          </button>
          <Link
            href="/inventory/products/new"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--vf-brand-primary)] px-3 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-[var(--vf-brand-primary-hover)] transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />{t("console.create.newProduct")}
          </Link>
        </div>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: t("app.products.total"), value: total.toLocaleString(tag),                icon: <Package className="h-4 w-4" />,    color: "text-[var(--vf-brand-primary)] bg-blue-50"    },
          { label: t("app.products.active"), value: products.length,      icon: <Package className="h-4 w-4" />,    color: "text-emerald-600 bg-emerald-50" },
          { label: t("app.products.avgMargin"), value: formatPercent(avgMargin, tag),      icon: <TrendingUp className="h-4 w-4" />, color: avgMargin < 20 ? "text-red-600 bg-red-50" : "text-[var(--vf-brand-primary)] bg-[var(--vf-brand-primary-subtle)]" },
        ].map(({ label, value, icon, color }) => (
          <div key={label} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${color} mb-3`}>{icon}</div>
            <p className="text-2xl font-bold tabular-nums text-gray-900">{value}</p>
            <p className="text-xs text-gray-400 mt-0.5">{label}</p>
          </div>
        ))}
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder={t("app.products.searchPlaceholder")}
          className="w-full rounded-xl border border-gray-200 bg-white py-2.5 pl-9 pr-9 text-sm text-gray-700 placeholder-gray-400 shadow-sm outline-none focus:border-gray-400 transition-colors"
        />
        {search && (
          <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2">
            <X className="h-4 w-4 text-gray-400" />
          </button>
        )}
      </div>
      <p className="text-[11px] text-gray-400 -mt-3">
        {t("app.products.csvFormat")} <code className="rounded bg-gray-100 px-1">name, sku, category, unit, purchase_price, sell_price, tax_rate</code>
      </p>

      {/* Products — ContentPanel (shadcn Table + detail Sheet) */}
      {!loading && filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-200 bg-white py-20 text-center">
          <Package className="mx-auto h-8 w-8 text-gray-200 mb-2" />
          <p className="text-sm text-gray-400">{search ? t("app.products.noMatch") : t("app.products.empty")}</p>
          {!search && (
            <Link href="/inventory/products/new"
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--vf-brand-primary)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--vf-brand-primary-hover)]">
              <Plus className="h-3.5 w-3.5" />{t("app.dashboard.addFirstProduct")}
            </Link>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <ContentPanel<Product>
            hideHeader
            title={t("console.tree.products")}
            rows={filtered}
            loading={loading}
            getRowId={(p) => p.id}
            columns={[
              { key: "name", header: t("app.common.product"), render: (p) => <span className="font-semibold text-foreground">{p.name}<span className="block font-mono text-xs font-normal text-muted-foreground sm:hidden">{p.sku}</span></span> },
              { key: "sku", className: "hidden sm:table-cell", header: t("app.common.sku"), render: (p) => <span className="font-mono text-xs text-muted-foreground">{p.sku}</span> },
              { key: "category", className: "hidden sm:table-cell", header: t("app.common.category"), render: (p) => p.category ? <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium">{p.category}</span> : <span className="text-gray-300">—</span> },
              { key: "purchase_price", header: t("app.products.buy"), className: "hidden text-right sm:table-cell", render: (p) => <span className="font-mono">{money(p.purchase_price)}</span> },
              { key: "sell_price", header: t("app.products.sell"), className: "text-right", render: (p) => <span className="font-mono font-semibold">{money(p.sell_price)}</span> },
              { key: "margin", header: t("app.products.margin"), className: "hidden text-right sm:table-cell", render: (p) => { const m = margin(p.purchase_price, p.sell_price); return m !== null ? <span className={`tabular-nums text-xs font-semibold ${m < 20 ? "text-red-500" : m < 40 ? "text-amber-500" : "text-emerald-600"}`}>{formatPercent(m, tag)}</span> : null; } },
              { key: "tax_rate", className: "hidden sm:table-cell", header: t("app.common.vat"), render: (p) => <VatBadge rate={p.tax_rate} /> },
              { key: "batch", header: t("inventory.batch_number"), render: (p) => { const b = batchesByProduct[p.id]; return b ? <ExpiryBadge batch={b} tExpiry={t("inventory.expiry_date")} /> : <span className="text-gray-300 text-xs">—</span>; } },
            ]}
            selected={selected}
            onSelect={setSelected}
            detailTitle={(p) => p.name}
            detailDescription={(p) => p.sku}
            renderDetail={(p) => {
              const m = margin(p.purchase_price, p.sell_price);
              const b = batchesByProduct[p.id];
              return (
                <div className="space-y-4">
                  <dl className="divide-y">
                    {([
                      [t("app.common.sku"), p.sku],
                      [t("app.common.category"), p.category || "—"],
                      [t("app.common.unit"), p.unit],
                      [t("app.products.buyPrice"), money(p.purchase_price)],
                      [t("app.products.sellPrice"), money(p.sell_price)],
                      [t("app.products.margin"), m !== null ? formatPercent(m, tag) : "—"],
                    ] as [string, string][]).map(([label, val]) => (
                      <div key={label} className="grid grid-cols-3 gap-2 py-2.5">
                        <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
                        <dd className="col-span-2 text-sm text-foreground">{val}</dd>
                      </div>
                    ))}
                    <div className="grid grid-cols-3 gap-2 py-2.5">
                      <dt className="text-xs font-medium text-muted-foreground">{t("app.common.vat")}</dt>
                      <dd className="col-span-2"><VatBadge rate={p.tax_rate} /></dd>
                    </div>
                    {b && (
                      <div className="grid grid-cols-3 gap-2 py-2.5">
                        <dt className="text-xs font-medium text-muted-foreground">{t("inventory.batch_number")}</dt>
                        <dd className="col-span-2"><ExpiryBadge batch={b} tExpiry={t("inventory.expiry_date")} /></dd>
                      </div>
                    )}
                  </dl>
                  <Link href={`/inventory/products/${p.id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--vf-brand-primary)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--vf-brand-primary-hover)]">
                    <Pencil className="h-3.5 w-3.5" />{t("app.products.edit")}
                  </Link>
                </div>
              );
            }}
          />
        </div>
      )}
    </div>
  );
}
