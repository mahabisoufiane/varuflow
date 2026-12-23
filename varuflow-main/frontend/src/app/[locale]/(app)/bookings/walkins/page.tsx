"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { api } from "@/lib/api-client";
import LoadError from "@/components/app/LoadError";
import { toast } from "sonner";
import { UserPlus, Clock, Trash2 } from "lucide-react";

/** A walk-in is an appointment that starts now, so it needs a service and a staff member. */
interface WalkIn {
  id: string;
  service_id: string;
  staff_id: string;
  customer_id: string | null;
  start_time: string;
  status: string;
  notes: string | null;
}

interface Named { id: string; name: string }

const EMPTY = { service_id: "", staff_id: "", customer_id: "", notes: "" };
const WAITING = ["booked", "confirmed", "checked_in"];

export default function WalkInsPage() {
  const t = useTranslations("bookings");
  const [queue, setQueue] = useState<WalkIn[]>([]);
  const [services, setServices] = useState<Named[]>([]);
  const [staff, setStaff] = useState<Named[]>([]);
  const [customers, setCustomers] = useState<Named[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [q, sv, st, cu] = await Promise.all([
        api.get<WalkIn[]>("/api/bookings/walk-in"),
        api.get<Named[]>("/api/bookings/services"),
        api.get<Named[]>("/api/bookings/staff"),
        api.get<{ id: string; company_name: string }[]>("/api/invoicing/customers?limit=500"),
      ]);
      setQueue(q.filter((w) => WAITING.includes(w.status)));
      setServices(sv);
      setStaff(st);
      setCustomers(cu.map((c) => ({ id: c.id, name: c.company_name })));
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function handleAdd() {
    setSaving(true);
    try {
      await api.post("/api/bookings/walk-in", {
        service_id: form.service_id,
        staff_id: form.staff_id,
        customer_id: form.customer_id || null,
        notes: form.notes.trim() || null,
      });
      toast.success(t("walkinAdded"));
      setForm(EMPTY);
      setShowAddForm(false);
      load();
    } catch {
      toast.error(t("walkinAddError"));
    } finally {
      setSaving(false);
    }
  }

  async function handleRemove(id: string) {
    try {
      await api.post(`/api/bookings/appointments/${id}/cancel`, {});
      toast.success(t("walkinRemoved"));
      load();
    } catch {
      toast.error(t("removeError"));
    }
  }

  const nameOf = (list: Named[], id: string | null) => list.find((x) => x.id === id)?.name;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin h-8 w-8 border-4 border-current border-t-transparent rounded-full" />
      </div>
    );
  }

  if (failed) return <LoadError onRetry={load} />;

  const selects = [
    { field: "service_id", label: t("pickService"), options: services },
    { field: "staff_id", label: t("pickStaff"), options: staff },
    { field: "customer_id", label: t("pickCustomer"), options: customers },
  ] as const;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="vf-text-1 text-2xl font-bold">{t("walkIns")}</h1>
        <button
          onClick={() => setShowAddForm(!showAddForm)}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90"
        >
          <UserPlus className="h-4 w-4" />
          {t("addWalkIn")}
        </button>
      </div>

      {showAddForm && (
        <div className="vf-bg-card vf-border rounded-lg p-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            {selects.map(({ field, label, options }) => (
              <select
                key={field}
                aria-label={label}
                value={form[field]}
                onChange={(e) => setForm((f) => ({ ...f, [field]: e.target.value }))}
                className="w-full rounded-md border px-3 py-2 text-sm vf-border"
              >
                <option value="">{label}</option>
                {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            ))}
          </div>
          <input
            value={form.notes}
            onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            placeholder={t("walkinNote")}
            className="w-full rounded-md border px-3 py-2 text-sm vf-border"
          />
          <button
            onClick={handleAdd}
            disabled={saving || !form.service_id || !form.staff_id}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90 disabled:opacity-50"
          >
            {t("confirm")}
          </button>
        </div>
      )}

      {queue.length === 0 ? (
        <p className="vf-text-m text-center py-12">{t("noWalkIns")}</p>
      ) : (
        <div className="space-y-3">
          {queue.map((item, idx) => (
            <div
              key={item.id}
              className="vf-bg-card vf-border rounded-lg p-4 flex items-center justify-between"
            >
              <div className="flex items-center gap-4">
                <span className="vf-text-m text-lg font-mono w-8 text-center">#{idx + 1}</span>
                <div>
                  <p className="vf-text-1 font-medium">{nameOf(customers, item.customer_id) ?? t("noCustomer")}</p>
                  <div className="flex flex-wrap items-center gap-3 vf-text-m text-sm">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {new Date(item.start_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                    <span>{nameOf(services, item.service_id) ?? "—"}</span>
                    <span>{nameOf(staff, item.staff_id) ?? "—"}</span>
                    {item.notes && <span>{item.notes}</span>}
                  </div>
                </div>
              </div>
              <button
                onClick={() => handleRemove(item.id)}
                aria-label={t("remove")}
                title={t("remove")}
                className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-sm text-destructive hover:bg-destructive/10 vf-border"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
