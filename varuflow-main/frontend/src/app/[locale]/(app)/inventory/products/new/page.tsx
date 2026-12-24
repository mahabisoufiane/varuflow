"use client";

import { api } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { useIntlLocale } from "@/hooks/useIntlLocale";
import { formatPercent } from "@/lib/intl-format";
import dynamic from "next/dynamic";
import type { OFFResult } from "@/components/barcode/BarcodeInput";

// Lazy-load: BarcodeInput pulls react-zxing (the multi-MB @zxing decoder). A
// static import drags that whole graph into this page's compile/bundle —
// first dev compile of this route took minutes because of it.
const BarcodeInput = dynamic(() => import("@/components/barcode/BarcodeInput"), { ssr: false });

const TAX_RATES = ["25", "12", "6", "0"];

const UNITS = ["st", "kg", "g", "l", "ml", "m", "cm", "box", "pall", "karton", "par"];

export default function NewProductPage() {
  const t = useTranslations();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "", sku: "", barcode: "", category: "", unit: "st",
    purchase_price: "", sell_price: "", tax_rate: "25", description: "",
  });

  function set(field: string, value: string) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  function handleProductLookup(data: OFFResult) {
    let filled = 0;
    setForm((f) => {
      const next = { ...f };
      if (!next.name && data.name) { next.name = data.name; filled++; }
      if (!next.category && data.category) { next.category = data.category; filled++; }
      return next;
    });
    if (filled > 0) {
      toast.success(t("app.products.autoFilled", { count: filled }));
    } else {
      toast.info(t("app.products.alreadyFilled"));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.post("/api/inventory/products", {
        name: form.name,
        sku: form.sku,
        barcode: form.barcode || null,
        category: form.category || null,
        unit: form.unit,
        purchase_price: form.purchase_price,
        sell_price: form.sell_price,
        tax_rate: form.tax_rate,
        description: form.description || null,
      });
      router.push("/inventory/products");
    } catch (e: unknown) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Button asChild variant="ghost" size="sm" className="mb-2 -ml-2 text-muted-foreground">
          <Link href="/inventory/products"><ArrowLeft className="mr-1 h-3.5 w-3.5" />{t("console.tree.products")}</Link>
        </Button>
        <h1 className="text-2xl font-bold text-[var(--vf-text-primary)] dark:text-gray-100">{t("console.create.newProduct")}</h1>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5 rounded-xl border bg-white p-6 dark:border-gray-700 dark:bg-gray-800">
        <div className="grid grid-cols-2 gap-4">
          <Field id="name" label={t("app.products.nameLabel")} value={form.name} onChange={(v) => set("name", v)} placeholder={t("app.products.namePlaceholder")} required />
          <Field id="sku" label={t("app.products.skuLabel")} value={form.sku} onChange={(v) => set("sku", v)} placeholder="HAV-001" required />
        </div>

        {/* Barcode — full-width with camera + hardware scanner */}
        <div className="space-y-1.5">
          <Label htmlFor="barcode">{t("app.products.barcodeLabel")}</Label>
          <BarcodeInput
            id="barcode"
            value={form.barcode}
            onChange={(v) => set("barcode", v)}
            onProductLookup={handleProductLookup}
            placeholder={t("app.products.barcodePlaceholder")}
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Field id="category" label={t("app.common.category")} value={form.category} onChange={(v) => set("category", v)} placeholder={t("app.products.categoryPlaceholder")} />
          <div className="space-y-1.5">
            <Label htmlFor="unit">{t("app.common.unit")}</Label>
            <select
              id="unit"
              value={form.unit}
              onChange={(e) => set("unit", e.target.value)}
              className="block h-10 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-[var(--vf-brand-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--vf-brand-primary)] dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
            >
              {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Field id="purchase_price" label={t("app.products.purchasePriceLabel")} type="number" step="0.01" value={form.purchase_price} onChange={(v) => set("purchase_price", v)} placeholder="12.50" required />
          <Field id="sell_price" label={t("app.products.sellPriceLabel")} type="number" step="0.01" value={form.sell_price} onChange={(v) => set("sell_price", v)} placeholder="24.00" required />
        </div>

        {form.purchase_price && form.sell_price && Number(form.sell_price) > 0 && (
          <MarginBar purchase={Number(form.purchase_price)} sell={Number(form.sell_price)} />
        )}

        <div className="space-y-1.5">
          <Label htmlFor="tax_rate">{t("app.products.vatRate")}</Label>
          <select id="tax_rate" value={form.tax_rate} onChange={(e) => set("tax_rate", e.target.value)}
            className="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-[var(--vf-brand-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--vf-brand-primary)] dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100">
            {TAX_RATES.map((r) => (
              <option key={r} value={r}>{t(`app.products.tax.${r}`)}</option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="description">{t("app.common.description")}</Label>
          <textarea id="description" rows={3} value={form.description} onChange={(e) => set("description", e.target.value)}
            className="block w-full resize-none rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-[var(--vf-brand-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--vf-brand-primary)] dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100" />
        </div>

        {error && (
          <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>
        )}

        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="outline" onClick={() => router.back()}>{t("common.cancel")}</Button>
          <Button type="submit" disabled={saving} className="bg-[var(--vf-brand-primary)] hover:bg-[var(--vf-brand-primary-hover)] text-white">
            {saving ? t("app.common.saving") : t("app.products.create")}
          </Button>
        </div>
      </form>
    </div>
  );
}

function MarginBar({ purchase, sell }: { purchase: number; sell: number }) {
  const t = useTranslations("app.products");
  const tag = useIntlLocale();
  const margin = ((sell - purchase) / sell) * 100;
  const color = margin < 10 ? "bg-red-500" : margin < 25 ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs text-gray-500 dark:text-gray-400">
        <span>{t("grossMargin")}</span>
        <span className={margin >= 25 ? "font-semibold text-emerald-600 dark:text-emerald-400" : "font-semibold text-amber-600"}>
          {formatPercent(margin, tag, 1)}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-gray-700">
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${Math.min(100, Math.max(0, margin))}%` }} />
      </div>
    </div>
  );
}

function Field({ id, label, value, onChange, placeholder, required, type = "text", step }: {
  id: string; label: string; value: string; onChange: (v: string) => void;
  placeholder?: string; required?: boolean; type?: string; step?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <input id={id} type={type} step={step} required={required}
        value={value} onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="block h-10 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-[var(--vf-brand-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--vf-brand-primary)] dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100" />
    </div>
  );
}
