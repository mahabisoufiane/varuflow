"use client"

import { useCallback, useEffect, useState } from "react"
import { useTranslations } from "next-intl"
import { api } from "@/lib/api-client"
import LoadError from "@/components/app/LoadError"
import { CheckCircle, Clock, Send } from "lucide-react"
import { toast } from "sonner"

/** Row of GET /api/invoicing/aging. `total_sek` is what is still unpaid. */
interface OverdueInvoice {
  invoice_id: string
  invoice_number: string
  customer: string
  total_sek: string
  due_date: string
  days_overdue: number
}

type AgingReport = Record<"days_1_30" | "days_31_60" | "days_61_90" | "days_90_plus", OverdueInvoice[]>

const STAGES = [
  { key: "stage_1", from: 1, color: "bg-yellow-100 text-yellow-800" },
  { key: "stage_2", from: 7, color: "bg-orange-100 text-orange-800" },
  { key: "stage_3", from: 14, color: "bg-red-100 text-red-800" },
  { key: "stage_4", from: 30, color: "bg-red-200 text-red-900" },
] as const

const stageOf = (daysOverdue: number) =>
  [...STAGES].reverse().find((s) => daysOverdue >= s.from) ?? STAGES[0]

export default function DunningPage() {
  const t = useTranslations("dunning")
  const [items, setItems] = useState<OverdueInvoice[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [sending, setSending] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const r = await api.get<AgingReport>("/api/invoicing/aging")
      setItems([...r.days_90_plus, ...r.days_61_90, ...r.days_31_60, ...r.days_1_30])
      setFailed(false)
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  async function sendReminder(invoiceId: string) {
    setSending(invoiceId)
    try {
      const r = await api.post<{ status: string; message: string }>(
        "/api/ai/actions/send-reminder", { invoice_id: invoiceId },
      )
      // "skipped" means no email left: already reminded today, or email is not set up.
      if (r.status === "sent") toast.success(t("reminder_sent"))
      else toast.warning(`${t("reminder_not_sent")} ${r.message ?? ""}`)
    } catch (e) {
      toast.error(`${t("reminder_not_sent")} ${e instanceof Error ? e.message : ""}`)
    } finally {
      setSending(null)
    }
  }

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold vf-text-1">{t("title")}</h1>
        <p className="vf-text-m mt-1">{t("description")}</p>
      </div>

      {loading ? (
        <div className="vf-bg-card vf-border rounded-lg p-8 text-center vf-text-m">{t("loading")}</div>
      ) : failed ? (
        <LoadError onRetry={load} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {STAGES.map((s) => (
              <div key={s.key} className="vf-bg-card vf-border rounded-lg p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${s.color}`}>
                    {t(s.key)}
                  </span>
                  <Clock className="w-4 h-4 vf-text-m" />
                </div>
                <p className="text-2xl font-semibold vf-text-1">
                  {items.filter((i) => stageOf(i.days_overdue).key === s.key).length}
                </p>
                <p className="text-sm vf-text-m">{t("invoices")}</p>
              </div>
            ))}
          </div>

          {items.length === 0 ? (
            <div className="vf-bg-card vf-border rounded-lg p-12 text-center">
              <CheckCircle className="w-12 h-12 mx-auto mb-4 vf-text-m" />
              <p className="vf-text-1 font-medium">{t("none")}</p>
            </div>
          ) : (
            <div className="vf-bg-card vf-border rounded-lg overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b vf-border">
                    {(["col_invoice", "col_customer", "col_amount", "col_due", "col_overdue", "col_stage"] as const).map((k) => (
                      <th key={k} className="text-left px-4 py-3 vf-text-m text-sm font-medium">{t(k)}</th>
                    ))}
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const stage = stageOf(item.days_overdue)
                    return (
                      <tr key={item.invoice_id} className="border-b vf-border last:border-b-0">
                        <td className="px-4 py-3 vf-text-1 font-medium">{item.invoice_number}</td>
                        <td className="px-4 py-3 vf-text-1">{item.customer}</td>
                        <td className="px-4 py-3 vf-text-1 font-medium">{Number(item.total_sek).toLocaleString()} SEK</td>
                        <td className="px-4 py-3 vf-text-m">{item.due_date}</td>
                        <td className="px-4 py-3 vf-text-1">{t("days", { count: item.days_overdue })}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${stage.color}`}>
                            {t(stage.key)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={() => sendReminder(item.invoice_id)}
                            disabled={sending === item.invoice_id}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-sm bg-blue-600 text-white hover:bg-blue-700 transition-colors disabled:opacity-50"
                          >
                            <Send className="w-3 h-3" />
                            {t("remind")}
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  )
}
