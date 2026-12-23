"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { COMPANY_SIZES, leadSchema } from "@/lib/lead";

export function DemoForm() {
  const t = useTranslations("demo");
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "invalid" | "error">("idle");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget).entries());
    const parsed = leadSchema.safeParse(data);
    if (!parsed.success) {
      setStatus("invalid");
      return;
    }
    setStatus("submitting");
    try {
      const res = await fetch("/api/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      setStatus(res.ok ? "success" : "error");
    } catch {
      setStatus("error");
    }
  }

  // The form is gone, so the thank-you takes the focus and is brought into view.
  const arrive = (el: HTMLParagraphElement | null) => { el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: "center" }); };
  if (status === "success") return <p className="form-done" role="status" tabIndex={-1} ref={arrive}>{t("success")}</p>;

  return (
    <form onSubmit={onSubmit} className="form">
      <label>{t("name")}<input name="name" autoComplete="name" required maxLength={200} /></label>
      <label>{t("company")}<input name="company" autoComplete="organization" required maxLength={200} /></label>
      <label>{t("email")}<input name="email" type="email" autoComplete="email" required maxLength={320} /></label>
      <label>
        {t("size")}
        <select name="size" required defaultValue="">
          <option value="" disabled>{t("sizePlaceholder")}</option>
          {COMPANY_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </label>
      <label className="full">{t("message")}<textarea name="message" rows={4} maxLength={2000} /></label>
      {(status === "error" || status === "invalid") && <p className="form-error" role="alert">{t(status)}</p>}
      <div className="full send">
        <button type="submit" className="button go" disabled={status === "submitting"}>{t(status === "submitting" ? "submitting" : "submit")}</button>
        <Link href="/legal/privacy" className="more" target="_blank">{t("privacy")}</Link>
      </div>
    </form>
  );
}
