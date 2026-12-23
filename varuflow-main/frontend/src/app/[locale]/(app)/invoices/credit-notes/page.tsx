"use client"

import { useState, useEffect } from "react"
import { api } from "@/lib/api-client"
import LoadError from "@/components/app/LoadError"
import { FileText, ArrowLeft } from "lucide-react"
import styles from "./page.module.scss"

const STATUS_MODULE: Record<string, keyof typeof styles> = { ISSUED: "statusIssued", DRAFT: "statusDraft", VOIDED: "statusVoided" }

interface CreditNote {
  id: string
  number: string | null
  invoice_id: string | null
  customer_id: string
  total: string
  currency: string
  reason: string | null
  created_at: string
  status: "DRAFT" | "ISSUED" | "VOIDED"
}

export default function CreditNotesPage() {
  const [creditNotes, setCreditNotes] = useState<CreditNote[]>([])
  const [customers, setCustomers] = useState<Record<string, string>>({})
  const [invoices, setInvoices] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    fetchCreditNotes()
  }, [])

  async function fetchCreditNotes() {
    try {
      setLoading(true)
      // Credit notes carry ids only; the names come from the two other lists.
      const [notes, customerList, invoiceList] = await Promise.all([
        api.get<CreditNote[]>("/api/credit-notes"),
        api.get<{ id: string; company_name: string }[]>("/api/invoicing/customers?limit=500"),
        api.get<{ id: string; invoice_number: string }[]>("/api/invoicing/invoices?limit=500"),
      ])
      setCreditNotes(notes)
      setCustomers(Object.fromEntries(customerList.map((c) => [c.id, c.company_name])))
      setInvoices(Object.fromEntries(invoiceList.map((i) => [i.id, i.invoice_number])))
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
          <h1 className="text-2xl font-semibold vf-text-1">Credit Notes</h1>
          <p className="vf-text-m mt-1">Manage credit notes linked to invoices</p>
        </div>
      </div>

      {loading ? (
        <div className="vf-bg-card vf-border rounded-lg p-8 text-center vf-text-m">
          Loading...
        </div>
      ) : failed ? (
        <LoadError onRetry={fetchCreditNotes} />
      ) : creditNotes.length === 0 ? (
        <div className="vf-bg-card vf-border rounded-lg p-12 text-center">
          <FileText className="w-12 h-12 mx-auto mb-4 vf-text-m" />
          <p className="vf-text-1 font-medium">No credit notes yet</p>
          <p className="vf-text-m mt-1">Credit notes will appear here once created.</p>
        </div>
      ) : (
        <div className="vf-bg-card vf-border rounded-lg overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="border-b vf-border">
                <th className="text-left px-4 py-3 vf-text-m text-sm font-medium">Number</th>
                <th className="text-left px-4 py-3 vf-text-m text-sm font-medium">Original Invoice</th>
                <th className="text-left px-4 py-3 vf-text-m text-sm font-medium">Customer</th>
                <th className="text-left px-4 py-3 vf-text-m text-sm font-medium">Reason</th>
                <th className="text-right px-4 py-3 vf-text-m text-sm font-medium">Amount</th>
                <th className="text-left px-4 py-3 vf-text-m text-sm font-medium">Status</th>
                <th className="text-left px-4 py-3 vf-text-m text-sm font-medium">Date</th>
              </tr>
            </thead>
            <tbody>
              {creditNotes.map((cn) => (
                <tr key={cn.id} className="border-b vf-border last:border-b-0 hover:bg-black/5 transition-colors">
                  <td className="px-4 py-3 vf-text-1 font-medium">{cn.number ?? "—"}</td>
                  <td className="px-4 py-3 vf-text-m flex items-center gap-1">
                    <ArrowLeft className="w-3 h-3" />
                    {cn.invoice_id ? invoices[cn.invoice_id] ?? "—" : "—"}
                  </td>
                  <td className="px-4 py-3 vf-text-1">{customers[cn.customer_id] ?? "—"}</td>
                  <td className="px-4 py-3 vf-text-m">{cn.reason ?? "—"}</td>
                  <td className="px-4 py-3 vf-text-1 text-right font-medium">
                    {Number(cn.total).toLocaleString()} {cn.currency}
                  </td>
                  <td className="px-4 py-3">
                    <span className={styles[STATUS_MODULE[cn.status] ?? "statusVoided"]}>
                      {cn.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 vf-text-m">{new Date(cn.created_at).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
