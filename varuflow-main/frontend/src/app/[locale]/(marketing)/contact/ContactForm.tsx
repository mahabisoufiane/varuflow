"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2, CheckCircle2 } from "lucide-react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "";
const FIELD =
  "vf-input w-full rounded-xl border px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[var(--vf-brand-primary)]";

/**
 * Leaves an address with POST /api/waitlist. That endpoint keeps the email and
 * the company name and nothing else, so the form asks for nothing else: a typed
 * message would be thrown away. Messages go by email.
 */
export default function ContactForm() {
  const t = useTranslations("contactForm");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setFailed(false);
    try {
      const res = await fetch(`${API}/api/waitlist`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), company_name: company.trim() || null }),
      });
      if (!res.ok) throw new Error(`waitlist answered ${res.status}`);
      setDone(true);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <div role="status" className="flex flex-col items-center gap-3 rounded-2xl border border-green-500/30 bg-green-500/10 px-8 py-10 text-center">
        <CheckCircle2 className="h-10 w-10 text-green-400" />
        <h3 className="vf-text-1 text-lg font-bold">{t("done_title")}</h3>
        <p className="vf-text-2 text-sm">{t("done_text")}</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <p className="vf-text-2 text-sm">
        {t("intro")}{" "}
        <a href="mailto:hello@varuflow.se" className="vf-text-1 underline">hello@varuflow.se</a>
      </p>
      <div>
        <label htmlFor="contact-email" className="vf-text-m mb-1.5 block text-xs font-medium">{t("email")} *</label>
        <input id="contact-email" type="email" required maxLength={255} value={email}
          onChange={(e) => setEmail(e.target.value)} className={FIELD} />
      </div>
      <div>
        <label htmlFor="contact-company" className="vf-text-m mb-1.5 block text-xs font-medium">{t("company")}</label>
        <input id="contact-company" maxLength={255} value={company}
          onChange={(e) => setCompany(e.target.value)} className={FIELD} />
      </div>
      {failed && <p role="alert" className="rounded-lg bg-red-500/10 px-4 py-3 text-sm text-red-400">{t("error")}</p>}
      <button type="submit" disabled={loading} className="vf-btn w-full rounded-xl py-3 text-sm font-semibold">
        {loading ? <span className="flex items-center justify-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />{t("sending")}</span> : t("submit")}
      </button>
    </form>
  );
}
