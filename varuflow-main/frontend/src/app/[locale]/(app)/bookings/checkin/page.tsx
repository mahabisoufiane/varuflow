"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { api } from "@/lib/api-client";
import LoadError from "@/components/app/LoadError";
import { toast } from "sonner";
import { CheckCircle2, XCircle, Search } from "lucide-react";
import styles from "./page.module.scss";

type Status = "booked" | "confirmed" | "checked_in" | "completed" | "cancelled" | "no_show" | "waitlisted";

interface Appointment {
  id: string;
  service_id: string;
  staff_id: string;
  customer_id: string | null;
  start_time: string;
  end_time: string;
  status: Status;
}

const STATUS_CLASS: Partial<Record<Status, keyof typeof styles>> = {
  checked_in: "statusCheckedIn",
  no_show: "statusNoShow",
  completed: "statusCompleted",
};

const HIDDEN: Status[] = ["cancelled", "waitlisted"];

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** Id → name lookup from a list the API returns. */
const byId = <T extends { id: string }>(list: T[], name: (row: T) => string) =>
  Object.fromEntries(list.map((row) => [row.id, name(row)])) as Record<string, string>;

export default function CheckInPage() {
  const t = useTranslations("bookings");
  const [bookings, setBookings] = useState<Appointment[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    try {
      const from = new Date();
      from.setHours(0, 0, 0, 0);
      const to = new Date(from);
      to.setDate(to.getDate() + 1);
      const day = new URLSearchParams({ start_from: from.toISOString(), start_to: to.toISOString() });
      // Appointments carry ids only; the names come from three other lists.
      const [list, services, staff, customers] = await Promise.all([
        api.get<Appointment[]>(`/api/bookings/appointments?${day}`),
        api.get<{ id: string; name: string }[]>("/api/bookings/services"),
        api.get<{ id: string; name: string }[]>("/api/bookings/staff"),
        api.get<{ id: string; company_name: string }[]>("/api/invoicing/customers?limit=500"),
      ]);
      setBookings(list.filter((b) => !HIDDEN.includes(b.status)));
      setNames({
        ...byId(services, (s) => s.name),
        ...byId(staff, (s) => s.name),
        ...byId(customers, (c) => c.company_name),
      });
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function setStatus(id: string, status: "checked_in" | "no_show") {
    try {
      await api.post(`/api/bookings/appointments/${id}/status`, { status });
      toast.success(t(status === "checked_in" ? "checkedIn" : "markedNoShow"));
      load();
    } catch {
      toast.error(t(status === "checked_in" ? "checkinError" : "noShowError"));
    }
  }

  const customerName = (b: Appointment) =>
    (b.customer_id && names[b.customer_id]) || t("noCustomer");

  const filtered = bookings.filter((b) =>
    customerName(b).toLowerCase().includes(search.toLowerCase())
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin h-8 w-8 border-4 border-current border-t-transparent rounded-full" />
      </div>
    );
  }

  if (failed) return <LoadError onRetry={load} />;

  return (
    <div className="space-y-6">
      <h1 className="vf-text-1 text-2xl font-bold">{t("checkIn")}</h1>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 vf-text-m" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("searchCustomer")}
          className="w-full rounded-md border pl-10 pr-3 py-2 text-sm vf-border"
        />
      </div>

      {filtered.length === 0 ? (
        <p className="vf-text-m text-center py-12">{t("noBookingsToday")}</p>
      ) : (
        <div className="space-y-3">
          {filtered.map((booking) => (
            <div
              key={booking.id}
              className="vf-bg-card vf-border rounded-lg p-4 flex items-center justify-between"
            >
              <div className="space-y-1">
                <p className="vf-text-1 font-medium">{customerName(booking)}</p>
                <p className="vf-text-m text-sm">
                  {names[booking.service_id] ?? "—"} &middot; {names[booking.staff_id] ?? "—"}
                </p>
                <p className="vf-text-m text-sm">
                  {time(booking.start_time)} &ndash; {time(booking.end_time)}
                </p>
                <span className={styles[STATUS_CLASS[booking.status] ?? "statusConfirmed"]}>
                  {t(`status_${booking.status}`)}
                </span>
              </div>

              {(booking.status === "booked" || booking.status === "confirmed") && (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setStatus(booking.id, "checked_in")}
                    className="inline-flex items-center gap-1 rounded-md bg-green-600 px-3 py-1.5 text-sm text-white hover:bg-green-700"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {t("checkInBtn")}
                  </button>
                  <button
                    onClick={() => setStatus(booking.id, "no_show")}
                    className="inline-flex items-center gap-1 rounded-md border border-red-300 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50"
                  >
                    <XCircle className="h-4 w-4" />
                    {t("noShow")}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
