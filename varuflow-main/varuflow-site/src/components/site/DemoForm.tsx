"use client";

/* The demo form checks itself, in the visitor's language: what is missing is said under its own field, and goes away as soon as
   it is put right. The browser's own bubbles are turned off, because they follow the phone's language and not the page's. */
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { COMPANY_SIZES, leadSchema } from "@/lib/lead";

const FIELDS = ["name", "company", "email", "size"] as const;
type Field = (typeof FIELDS)[number];
type Problems = Partial<Record<Field, "missing" | "wrong">>;

export function DemoForm() {
  const t = useTranslations("demo");
  const id = "demo"; // there is never more than one form on a page
  const form = useRef<HTMLFormElement>(null);
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">("idle");
  const [problems, setProblems] = useState<Problems>({});
  const [tries, setTries] = useState(0);

  const read = () => Object.fromEntries(new FormData(form.current!).entries()) as Record<string, string>;
  const check = (data: Record<string, string>): Problems => {
    const found: Problems = {}, parsed = leadSchema.safeParse(data);
    for (const f of FIELDS) if (!data[f]?.trim()) found[f] = "missing";
    if (!found.email && !/^\S+@\S+\.\S{2,}$/.test(data.email.trim())) found.email = "wrong";
    // The rules of the server have the last word.
    if (!parsed.success && !Object.keys(found).length) found.email = "wrong";
    return found;
  };

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = read(), found = check(data);
    setProblems(found); setTries(tries + 1);
    const first = FIELDS.find((f) => found[f]);
    if (first) {
      setStatus("idle");
      form.current!.querySelector<HTMLElement>(`[name=${first}]`)!.focus();
      return;
    }
    setStatus("submitting");
    try {
      const res = await fetch("/api/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(leadSchema.safeParse(data).data ?? data),
      });
      setStatus(res.ok ? "success" : "error");
    } catch {
      setStatus("error");
    }
  }
  // A field with a message is looked at again while it is being put right.
  const again = (field: Field) => { if (problems[field]) { const now = check(read())[field]; setProblems({ ...problems, [field]: now }); } };

  // The form is gone, so the thank-you takes the focus and is brought into view.
  const arrive = (el: HTMLDivElement | null) => { el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: "center" }); };
  if (status === "success") return (
    <div className="form-done" role="status" tabIndex={-1} ref={arrive}>
      <svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32" /><path d="M19 33l9 9 18-20" pathLength={1} /></svg>
      <p>{t("success")}</p>
    </div>
  );

  const said = (field: Field) => problems[field] && (
    <span className="field-problem" id={`${id}-${field}`} key={`${field}${tries}`}>
      <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" /><path d="M10 5v6M10 14.4v.2" /></svg>{t(`${field}Problem.${problems[field]}`)}
    </span>
  );
  const input = (field: "name" | "company" | "email", rest: React.InputHTMLAttributes<HTMLInputElement>) => (
    <div className="field" data-problem={problems[field] ? tries % 2 + 1 : undefined}>
      <input id={`${id}-in-${field}`} name={field} placeholder=" " aria-required="true" aria-invalid={!!problems[field]} aria-describedby={problems[field] ? `${id}-${field}` : undefined} onChange={() => again(field)} {...rest} />
      <label htmlFor={`${id}-in-${field}`}>{t(field)}</label>
      {said(field)}
    </div>
  );

  return (
    <form onSubmit={onSubmit} className="form" ref={form} noValidate>
      {input("name", { autoComplete: "name", maxLength: 200 })}
      {input("company", { autoComplete: "organization", maxLength: 200 })}
      <div className="full">{input("email", { type: "email", inputMode: "email", autoComplete: "email", maxLength: 320 })}</div>
      <fieldset className="full field sizes" data-problem={problems.size ? tries % 2 + 1 : undefined} aria-describedby={problems.size ? `${id}-size` : undefined}>
        <legend>{t("size")}</legend>
        <div>{COMPANY_SIZES.map((s) => <label key={s}><input type="radio" name="size" value={s} onChange={() => again("size")} /><span>{s.replace("-", "–")}</span></label>)}</div>
        {said("size")}
      </fieldset>
      <div className="full field"><textarea id={`${id}-in-message`} name="message" rows={3} maxLength={2000} placeholder=" " /><label htmlFor={`${id}-in-message`}>{t("message")}</label></div>
      {status === "error" && <p className="form-error" role="alert"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" /><path d="M10 5v6M10 14.4v.2" /></svg>{t("error")}</p>}
      <div className="full send">
        <button type="submit" className="button go" disabled={status === "submitting"} data-busy={status === "submitting"}>{t(status === "submitting" ? "submitting" : "submit")}</button>
        <Link href="/legal/privacy" className="more" target="_blank">{t("privacy")}</Link>
      </div>
    </form>
  );
}
