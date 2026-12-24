"use client";

import { api } from "@/lib/api-client";
import { fetchAllPages } from "@/lib/dashboard-totals";
import { Link } from "@/i18n/navigation";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useIntlLocale } from "@/hooks/useIntlLocale";
import { formatWhole } from "@/lib/intl-format";
import { cn } from "@/lib/utils";
import { cx } from "@/lib/cx";
import styles from "./page.module.scss";
import {
  AlertTriangle, ArrowRight, CheckCircle2, FileDown, Package,
  Plus, TrendingDown, Warehouse, Activity, ShoppingCart, Search, Printer, Truck,
} from "lucide-react";
import { AutoReorderBadge } from "@/components/inventory/AutoReorderBadge";
import { Stagger, StaggerItem } from "@/components/motion";
import { EmptyState } from "@/components/ui/EmptyState";
import { EmptyInventory } from "@/components/illustrations";

interface StockLevel {
  id: string;
  product_id: string;
  warehouse_id: string;
  quantity: number;
  min_threshold: number;
  is_low: boolean;
  product: {
    id: string;
    name: string;
    sku: string;
    unit: string;
    category?: string;
    // v38 (Item 16) — auto-reorder fields surfaced by ProductOut so
    // the badge can render without a second fetch. Optional so the
    // row still works if the backend (or a stale cached response)
    // omits them.
    auto_reorder_enabled?: boolean;
    preferred_supplier_id?: string | null;
    reorder_level?: number;
  };
  warehouse: { id: string; name: string };
}

function StockBar({ qty, min }: { qty: number; min: number }) {
  const tag = useIntlLocale();
  const pct = min > 0 ? Math.min(100, Math.round((qty / (min * 3)) * 100)) : 100;
  const color = pct <= 33 ? "bg-red-400" : pct <= 66 ? "bg-amber-400" : "bg-emerald-400";
  return (
    <div className="flex items-center gap-2">
      <div className={cx("h-1.5 w-16 rounded-full overflow-hidden", styles.progressBg)}>
        <div className={cn("h-full rounded-full transition-all", color)} style={{ width: `${pct}%` }} />
      </div>
      <span className="tabular-nums text-[13px] font-semibold vf-text-1">{formatWhole(qty, tag)}</span>
    </div>
  );
}

export default function InventoryPage() {
  const t = useTranslations();
  const tag = useIntlLocale();
  const fmt = (n: number) => formatWhole(n, tag);
  const [stock, setStock]     = useState<StockLevel[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch]   = useState("");
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    fetchAllPages((limit, offset) => api.get<StockLevel[]>(`/api/inventory/stock?limit=${limit}&offset=${offset}`))
      .then(setStock)
      .catch((e) => toast.error((e as Error).message))
      .finally(() => setLoading(false));
  }, []);

  async function handleExportExcel() {
    setExporting(true);
    try {
      const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
      await api.downloadBlob("/api/reports/excel/inventory", `inventory_${today}.xlsx`);
    } catch (e: unknown) { toast.error((e as Error).message); }
    finally { setExporting(false); }
  }

  const lowStock        = stock.filter(s => s.is_low);
  const totalProducts   = new Set(stock.map(s => s.product_id)).size;
  const totalWarehouses = new Set(stock.map(s => s.warehouse_id)).size;
  const healthyCount    = stock.length - lowStock.length;

  const filtered = stock.filter(s =>
    s.product.name.toLowerCase().includes(search.toLowerCase()) ||
    s.product.sku.toLowerCase().includes(search.toLowerCase())
  );

  const NAV_TILES = [
    { href: "/inventory/products",        icon: Package,      label: t("console.tree.products"), sub: t("app.inventory.itemsCount", { count: totalProducts }) },
    { href: "/inventory/warehouses",      icon: Warehouse,    label: t("console.tree.warehouses"), sub: t("app.inventory.locationsCount", { count: totalWarehouses }) },
    { href: "/inventory/movements",       icon: Activity,     label: t("app.inventory.movements"), sub: t("app.inventory.movementsText") },
    { href: "/inventory/purchase-orders", icon: ShoppingCart, label: t("console.tree.purchaseOrders"), sub: t("app.inventory.purchaseOrdersText") },
    { href: "/inventory/labels",          icon: Printer,      label: t("app.inventory.labels"), sub: t("app.inventory.labelsText") },
    { href: "/inventory/transfers",       icon: Truck,        label: t("app.inventory.transfers"), sub: t("app.inventory.transfersText") },
  ];

  return (
    <div className="space-y-6">

      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight vf-text-1">{t("nav.inventory")}</h1>
          <p className="text-xs vf-text-m mt-0.5">{t("app.inventory.subtitle")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleExportExcel}
            disabled={exporting}
            className="vf-btn-ghost text-xs disabled:opacity-50"
            title={t("app.common.excelTitle")}
          >
            <FileDown className="h-3.5 w-3.5" />
            {exporting ? t("app.common.exporting") : "Excel"}
          </button>
          <Link href="/inventory/products/new" className="vf-btn text-xs">
            <Plus className="h-3.5 w-3.5" />{t("app.dashboard.addProduct")}
          </Link>
        </div>
      </div>

      {/* ── KPI strip ───────────────────────────────────────────────────── */}
      <Stagger className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: t("console.tree.products"), value: totalProducts,   icon: <Package className="h-4 w-4" />,      col: "text-indigo-400 bg-indigo-500/10"  },
          { label: t("console.tree.warehouses"), value: totalWarehouses, icon: <Warehouse className="h-4 w-4" />,    col: "text-violet-400 bg-violet-500/10"  },
          { label: t("app.dashboard.lowStock"), value: lowStock.length, icon: <TrendingDown className="h-4 w-4" />, col: lowStock.length > 0 ? "text-red-400 bg-red-500/10" : "text-emerald-400 bg-emerald-500/10" },
          { label: t("app.inventory.healthy"), value: healthyCount,    icon: <CheckCircle2 className="h-4 w-4" />, col: "text-emerald-400 bg-emerald-500/10" },
        ].map(({ label, value, icon, col }) => (
          <StaggerItem key={label} className={cx("vf-section", styles.kpiCard)}>
            <div className={cn("inline-flex h-9 w-9 items-center justify-center rounded-xl mb-3", col)}>{icon}</div>
            <p className="text-[10px] font-semibold vf-text-m uppercase tracking-wide mb-1">{label}</p>
            <p className="text-xl font-bold tabular-nums vf-text-1">{loading ? "—" : fmt(value)}</p>
          </StaggerItem>
        ))}
      </Stagger>

      {/* ── Nav tiles ───────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {NAV_TILES.map(({ href, icon: Icon, label, sub }) => (
          <Link key={href} href={href}
            className={cx("group vf-section p-4 flex items-center gap-3 hover:shadow-card hover:bg-[var(--vf-bg-elevated)] transition-all", styles.kpiCard)}>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--vf-bg-elevated)]">
              <Icon className="h-4 w-4 vf-text-m group-hover:text-indigo-500 transition-colors" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-semibold vf-text-1">{label}</p>
              <p className="text-xs vf-text-m truncate mt-0.5">{sub}</p>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 vf-text-m group-hover:text-indigo-500 transition-colors" />
          </Link>
        ))}
      </div>

      {/* ── Low stock alerts ────────────────────────────────────────────── */}
      {!loading && lowStock.length > 0 && (
        <div className={cx("rounded-xl p-5", styles.alertBanner)}>
          <div className="flex items-center gap-2 mb-4">
            <AlertTriangle className="h-4 w-4 text-red-400" />
            <h2 className="text-[13px] font-semibold text-red-400">{t("app.dashboard.lowStockAlerts")}</h2>
            <span className="ml-auto rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-bold text-white">
              {lowStock.length}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {lowStock.map(s => (
              <div key={s.id} className="vf-section flex items-center gap-3 px-4 py-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-500/10">
                  <AlertTriangle className="h-3.5 w-3.5 text-red-400" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] font-semibold vf-text-1 truncate">{s.product.name}</p>
                  <p className="text-xs vf-text-m">{s.product.sku} · {s.warehouse.name}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[14px] font-bold text-red-400 tabular-nums">{fmt(s.quantity)}</p>
                  <p className="text-[11px] vf-text-m">{t("app.common.minQty", { qty: fmt(s.min_threshold) })}</p>
                </div>
              </div>
            ))}
          </div>
          <Link href="/inventory/purchase-orders/new"
            className={cx("mt-3 flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold text-red-400 hover:bg-red-500/10 transition-colors", styles.alertDot)}>
            <ShoppingCart className="h-3.5 w-3.5" />{t("app.inventory.createPo")}
          </Link>
        </div>
      )}

      {/* ── Stock table ──────────────────────────────────────────────────── */}
      <div className="vf-section">
        <div className="vf-section-header">
          <h2 className="text-[13px] font-semibold vf-text-1">{t("app.inventory.allLevels")}</h2>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 vf-text-m pointer-events-none" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={t("app.inventory.searchPlaceholder")}
              className="vf-input text-xs pl-8 w-52 h-[34px]"
            />
          </div>
        </div>

        {loading ? (
          <div>
            {[1,2,3,4].map(i => (
              <div key={i} className={cx("flex gap-4 px-5 py-4", styles.skeletonRow)}>
                <div className="h-4 w-40 skeleton rounded" />
                <div className="h-4 w-20 skeleton rounded" />
                <div className="ml-auto h-4 w-24 skeleton rounded" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            illustration={<EmptyInventory />}
            title={search ? t("common.noResults") : t("app.inventory.noStock")}
            description={search ? t("app.common.tryAnotherSearch") : t("app.inventory.noStockText")}
          />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className={styles.tableHeader}>
                <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-wide vf-text-m">{t("app.common.product")}</th>
                <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-wide vf-text-m">{t("app.common.sku")}</th>
                <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-wide vf-text-m hidden md:table-cell">{t("app.common.warehouse")}</th>
                <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-wide vf-text-m">{t("app.inventory.stockLevel")}</th>
                <th className="px-5 py-3 text-center text-[11px] font-semibold uppercase tracking-wide vf-text-m hidden sm:table-cell">{t("app.common.status")}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(s => (
                <tr key={s.id} className={cx("vf-row", styles.tableRow)}>
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Link href={`/inventory/products/${s.product_id}`}
                        className="font-medium vf-text-1 hover:text-indigo-500 transition-colors">
                        {s.product.name}
                      </Link>
                      <AutoReorderBadge
                        autoReorderEnabled={s.product.auto_reorder_enabled}
                        preferredSupplierId={s.product.preferred_supplier_id}
                        reorderLevel={s.product.reorder_level}
                        currentStock={s.quantity}
                      />
                    </div>
                    {s.product.category && (
                      <p className="text-xs vf-text-m mt-0.5">{s.product.category}</p>
                    )}
                  </td>
                  <td className="px-5 py-3.5 font-mono text-xs vf-text-m">{s.product.sku}</td>
                  <td className="px-5 py-3.5 text-[13px] vf-text-2 hidden md:table-cell">{s.warehouse.name}</td>
                  <td className="px-5 py-3.5">
                    <StockBar qty={s.quantity} min={s.min_threshold} />
                    <p className="text-[11px] vf-text-m mt-0.5">{t("app.common.minQty", { qty: fmt(s.min_threshold) })} {s.product.unit}</p>
                  </td>
                  <td className="px-5 py-3.5 text-center hidden sm:table-cell">
                    {s.is_low ? (
                      <span className="pill-overdue">
                        <AlertTriangle className="h-3 w-3" />{t("app.inventory.low")}
                      </span>
                    ) : (
                      <span className="pill-paid">
                        <CheckCircle2 className="h-3 w-3" />{t("app.inventory.ok")}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
