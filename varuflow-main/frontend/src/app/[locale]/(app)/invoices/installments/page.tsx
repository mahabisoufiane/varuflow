"use client"

import { useState, useEffect } from "react"
import { api } from "@/lib/api-client"
import LoadError from "@/components/app/LoadError"
import { CalendarClock, CheckCircle, AlertCircle, Clock } from "lucide-react"
import styles from "./page.module.scss"

/** Row of GET /api/invoicing/installments: one invoice with its whole plan. */
interface InstallmentPlan {
  invoice_id: string
  invoice_number: string
  customer_name: string
  total_sek: string
  paid_sek: string
  installment_count: number
  paid_count: number
  next_due_date: string | null
  status: "active" | "completed" | "overdue"
}

const statusConfig = {
  active: { label: "Active", icon: Clock },
  completed: { label: "Completed", icon: CheckCircle },
  overdue: { label: "Overdue", icon: AlertCircle },
}

const STATUS_MODULE: Record<string, keyof typeof styles> = {
  active:    "statusActive",
  completed: "statusCompleted",
  overdue:   "statusOverdue",
}

export default function InstallmentsPage() {
  const [installments, setInstallments] = useState<InstallmentPlan[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    fetchInstallments()
  }, [])

  async function fetchInstallments() {
    try {
      setLoading(true)
      const data = await api.get<InstallmentPlan[]>("/api/invoicing/installments")
      setInstallments(data)
      setFailed(false)
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold vf-text-1">Installment Plans</h1>
          <p className="vf-text-m mt-1">Track active installment plans and payment progress</p>
        </div>
      </div>

      {loading ? (
        <div className="vf-bg-card vf-border rounded-lg p-8 text-center vf-text-m">
          Loading...
        </div>
      ) : failed ? (
        <LoadError onRetry={fetchInstallments} />
      ) : installments.length === 0 ? (
        <div className="vf-bg-card vf-border rounded-lg p-12 text-center">
          <CalendarClock className="w-12 h-12 mx-auto mb-4 vf-text-m" />
          <p className="vf-text-1 font-medium">No installment plans</p>
        </div>
      ) : (
        <div className="grid gap-4">
          {installments.map((plan) => {
            const cfg = statusConfig[plan.status]
            const StatusIcon = cfg.icon
            const total = Number(plan.total_sek)
            const paid = Number(plan.paid_sek)
            const progress = total > 0 ? (paid / total) * 100 : 0

            return (
              <div key={plan.invoice_id} className="vf-bg-card vf-border rounded-lg p-5">
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <p className="vf-text-1 font-medium">{plan.customer_name}</p>
                    <p className="vf-text-m text-sm">Invoice {plan.invoice_number}</p>
                  </div>
                  <span className={styles[STATUS_MODULE[plan.status] ?? "statusActive"]}>
                    <StatusIcon className="w-3 h-3" />
                    {cfg.label}
                  </span>
                </div>

                <div className="mb-3">
                  <div className="flex justify-between text-sm mb-1">
                    <span className="vf-text-m">{plan.paid_count} of {plan.installment_count} payments</span>
                    <span className="vf-text-1 font-medium">{paid.toLocaleString()} / {total.toLocaleString()} SEK</span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-2">
                    <div
                      className={`h-2 rounded-full transition-all ${plan.status === "overdue" ? "bg-red-500" : "bg-blue-600"}`}
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>

                {plan.next_due_date && (
                  <p className="vf-text-m text-sm">
                    Next payment due: {new Date(plan.next_due_date).toLocaleDateString()}
                  </p>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
