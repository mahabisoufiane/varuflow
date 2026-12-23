"use client";

import { useRef, useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { api } from "@/lib/api-client";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";

const STEPS = ["company", "money", "product", "customer", "team", "done"] as const;
type Step = (typeof STEPS)[number];

const CURRENCIES = ["SEK", "NOK", "DKK", "EUR", "USD", "GBP"];
// Sweden 10 digits, Norway 9, Denmark 8. Other countries have letters or more digits.
const ORG_NUMBER = /^(\d{6}-?\d{4}|\d{3} ?\d{3} ?\d{3}|\d{2} ?\d{2} ?\d{2} ?\d{2}|(?=.*[A-Za-z])[\w .\-/]{4,20}|\d{11,14})$/;
const CONTROL = "block w-full rounded-md border border-gray-300 bg-white px-3 py-2.5 text-base text-gray-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-[#1a2332]";

/** "1 290,50" as people type it, as a number. */
const price = (text: string) => Number(text.replace(/[\s\u00a0]/g, "").replace(",", "."));

export default function OnboardingPage() {
  const t = useTranslations("welcome");
  const format = useFormatter();
  const locale = useLocale();
  const router = useRouter();
  const top = useRef<HTMLHeadingElement>(null);

  const [step, setStep] = useState<Step>("company");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bad, setBad] = useState<Record<string, string>>({});
  // What is already saved, so going back never makes a second one.
  const [saved, setSaved] = useState<{ company?: boolean; product?: string; customer?: string; team?: string }>({});
  const [trialEnds, setTrialEnds] = useState<string | null>(null);

  const [company, setCompany] = useState({ company_name: "", org_number: "", vat_number: "", address: "" });
  const [money, setMoney] = useState({ currency: "SEK", month: 1 });
  const [product, setProduct] = useState({ name: "", sku: "", sell: "", buy: "", tax: "25" });
  const [customer, setCustomer] = useState({ company_name: "", email: "", org_number: "" });
  const [team, setTeam] = useState({ email: "", role: "MEMBER" });

  function show(next: Step) {
    setError(null);
    setBad({});
    setStep(next);
    requestAnimationFrame(() => top.current?.focus());
  }
  const next = () => show(STEPS[STEPS.indexOf(step) + 1]);
  const back = () => show(STEPS[STEPS.indexOf(step) - 1]);

  /** Checks the fields, saves, and says in plain words what went wrong. */
  async function save(problems: Record<string, string | false>, run: () => Promise<void>) {
    const wrong = Object.fromEntries(Object.entries(problems).filter(([, v]) => v)) as Record<string, string>;
    setBad(wrong);
    setError(null);
    const first = Object.keys(wrong)[0];
    if (first) return document.getElementById(first)?.focus();
    setBusy(true);
    try {
      await run();
    } catch (e) {
      if ((e as { status?: number }).status === 401) return router.push("/auth/login");
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const saveCompany = () => save({
    company_name: !company.company_name.trim() && t("needName"),
    org_number: !!company.org_number && !ORG_NUMBER.test(company.org_number.trim()) && t("orgNumberForm"),
  }, async () => {
    const body = Object.fromEntries(Object.entries(company).map(([k, v]) => [k, v.trim() || null]));
    if (!saved.company) {
      const me = await api.post<{ organization: { trial_ends_at: string | null } }>("/api/auth/onboarding", body);
      setTrialEnds(me.organization?.trial_ends_at ?? null);
      setSaved((s) => ({ ...s, company: true }));
    }
    // Also after creating: a company that was there already (page loaded again) keeps its old details otherwise.
    await api.put("/api/auth/org", body);
    next();
  });

  const saveMoney = () => save({}, async () => {
    await api.post("/api/onboarding/wizard/org-setup", {
      company_name: company.company_name.trim(), base_currency: money.currency, fiscal_year_start: money.month,
    });
    next();
  });

  const saveProduct = () => save({
    p_name: !product.name.trim() && t("needProduct"),
    p_sell: !(price(product.sell) > 0) && t("needPrice"),
    p_buy: !!product.buy && !(price(product.buy) >= 0) && t("needNumber"),
  }, async () => {
    await api.post("/api/inventory/products", {
      name: product.name.trim(),
      sku: product.sku.trim() || "1001",
      sell_price: price(product.sell),
      purchase_price: product.buy ? price(product.buy) : 0,
      tax_rate: Number(product.tax),
    });
    setSaved((s) => ({ ...s, product: product.name.trim() }));
  });

  const saveCustomer = () => save({ c_name: !customer.company_name.trim() && t("needName") }, async () => {
    await api.post("/api/invoicing/customers", {
      company_name: customer.company_name.trim(), email: customer.email.trim() || null, org_number: customer.org_number.trim() || null,
    });
    setSaved((s) => ({ ...s, customer: customer.company_name.trim() }));
  });

  const invite = () => save({ t_email: !/^\S+@\S+\.\S+$/.test(team.email.trim()) && t("needEmail") }, async () => {
    await api.post("/api/team/invite", { ...team, email: team.email.trim(), locale });
    setSaved((s) => ({ ...s, team: team.email.trim() }));
  });

  const finish = () => save({}, async () => {
    await api.post("/api/onboarding/wizard/complete", {});
    router.push("/dashboard");
  });

  const field = (id: string, label: string, value: string, set: (v: string) => void, more: React.InputHTMLAttributes<HTMLInputElement> & { hint?: string } = {}) => {
    const { hint, ...rest } = more;
    const note = bad[id] ?? hint;
    return (
      <div className="space-y-1">
        <label htmlFor={id} className="block text-sm font-medium text-gray-800">{label}</label>
        <input id={id} value={value} onChange={(e) => set(e.target.value)} aria-invalid={!!bad[id]}
          aria-describedby={note ? `${id}-note` : undefined}
          className={`${CONTROL} ${bad[id] ? "border-red-600" : ""}`} {...rest} />
        {note && <p id={`${id}-note`} className={`text-sm ${bad[id] ? "text-red-700" : "text-gray-600"}`}>{note}</p>}
      </div>
    );
  };
  const choice = (id: string, label: string, value: string, set: (v: string) => void, options: [string, string][]) => (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium text-gray-800">{label}</label>
      <select id={id} value={value} onChange={(e) => set(e.target.value)} className={CONTROL}>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </div>
  );
  const done = (text: string) => (
    <p role="status" className="flex items-center gap-3 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-800">
      <Check className="h-5 w-5 shrink-0" aria-hidden />{text}
    </p>
  );

  const at = STEPS.indexOf(step);
  const optional = step === "product" || step === "customer" || step === "team";
  const isSaved = optional && !!saved[step];
  const act = { company: saveCompany, money: saveMoney, product: saveProduct, customer: saveCustomer, team: invite, done: finish }[step];

  return (
    <main className="flex min-h-screen justify-center bg-gray-50 px-4 py-10">
      <div className="w-full max-w-lg">
        <p className="text-center text-2xl font-bold text-[#1a2332]">Varuflow</p>
        <p className="mt-2 text-center text-sm text-gray-600" aria-live="polite">{t("stepOf", { step: at + 1, total: STEPS.length })}</p>
        <div className="mt-3 mb-6 flex gap-1.5" aria-hidden>
          {STEPS.map((s, i) => <div key={s} className={`h-1.5 flex-1 rounded-full ${i <= at ? "bg-[#1a2332]" : "bg-gray-200"}`} />)}
        </div>

        <form noValidate onSubmit={(e) => { e.preventDefault(); if (isSaved) next(); else act(); }}
          className="space-y-5 rounded-xl border bg-white p-6 shadow-sm sm:p-8">
          <div>
            <h1 ref={top} tabIndex={-1} className="text-xl font-semibold text-gray-900 focus:outline-none">{t(`${step}.title`, { name: company.company_name })}</h1>
            <p className="mt-1 text-sm text-gray-600">{t(`${step}.text`)}</p>
          </div>

          {step === "company" && <>
            {field("company_name", t("name"), company.company_name, (v) => setCompany({ ...company, company_name: v }), { autoComplete: "organization", maxLength: 255 })}
            {field("org_number", t("orgNumber"), company.org_number, (v) => setCompany({ ...company, org_number: v }), { hint: t("orgNumberHint"), placeholder: "556000-0000" })}
            {field("vat_number", t("vatNumber"), company.vat_number, (v) => setCompany({ ...company, vat_number: v }), { hint: t("vatNumberHint"), placeholder: "SE556000000001", maxLength: 30 })}
            {field("address", t("address"), company.address, (v) => setCompany({ ...company, address: v }), { autoComplete: "street-address", maxLength: 500 })}
          </>}

          {step === "money" && <>
            {choice("currency", t("currency"), money.currency, (v) => setMoney({ ...money, currency: v }), CURRENCIES.map((c) => [c, c]))}
            {choice("month", t("month"), String(money.month), (v) => setMoney({ ...money, month: Number(v) }),
              Array.from({ length: 12 }, (_, i) => [String(i + 1), format.dateTime(new Date(2026, i, 15), { month: "long" })]))}
          </>}

          {step === "product" && (saved.product ? done(t("added", { name: saved.product })) : <>
            {field("p_name", t("productName"), product.name, (v) => setProduct({ ...product, name: v }), { maxLength: 255 })}
            {field("p_sku", t("sku"), product.sku, (v) => setProduct({ ...product, sku: v }), { hint: t("skuHint"), maxLength: 100 })}
            <div className="grid grid-cols-2 gap-4">
              {field("p_sell", t("sell"), product.sell, (v) => setProduct({ ...product, sell: v }), { inputMode: "decimal" })}
              {field("p_buy", t("buy"), product.buy, (v) => setProduct({ ...product, buy: v }), { inputMode: "decimal" })}
            </div>
            {choice("p_tax", t("vat"), product.tax, (v) => setProduct({ ...product, tax: v }), ["25", "12", "6", "0"].map((x) => [x, `${x} %`]))}
          </>)}

          {step === "customer" && (saved.customer ? done(t("added", { name: saved.customer })) : <>
            {field("c_name", t("name"), customer.company_name, (v) => setCustomer({ ...customer, company_name: v }), { maxLength: 255 })}
            {field("c_email", t("email"), customer.email, (v) => setCustomer({ ...customer, email: v }), { type: "email", hint: t("customerEmailHint") })}
            {field("c_org", t("orgNumber"), customer.org_number, (v) => setCustomer({ ...customer, org_number: v }), { maxLength: 20 })}
          </>)}

          {step === "team" && (saved.team ? done(t("invited", { email: saved.team })) : <>
            {field("t_email", t("email"), team.email, (v) => setTeam({ ...team, email: v }), { type: "email" })}
            {choice("t_role", t("role"), team.role, (v) => setTeam({ ...team, role: v }), [["MEMBER", t("member")], ["ADMIN", t("admin")]])}
          </>)}

          {step === "done" && trialEnds && done(t("trial", { date: format.dateTime(new Date(trialEnds), { day: "numeric", month: "long" }) }))}

          {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

          <Button type="submit" disabled={busy} className="h-12 w-full bg-[#1a2332] text-white hover:bg-[#2a3342]">
            {t(busy ? "saving" : isSaved ? "next" : `${step}.go`)}
          </Button>
          {(at > 0 || optional) && (
            <div className="flex justify-between">
              {at > 0 ? <Button type="button" variant="ghost" onClick={back} disabled={busy}>{t("back")}</Button> : <span />}
              {optional && !isSaved && <Button type="button" variant="ghost" onClick={next} disabled={busy}>{t("skip")}</Button>}
            </div>
          )}
        </form>
      </div>
    </main>
  );
}
