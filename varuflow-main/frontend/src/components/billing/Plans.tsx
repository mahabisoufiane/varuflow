"use client";

import { useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Check, CreditCard } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { SecondFactorForm, TurnOnSecondFactor, needsCode, needsSetup, type NeedsCode } from "./SecondFactor";

export interface PlanInfo {
  plan: string;
  plan_tier?: string | null;
  active_plan?: string;
  trial_started_at?: string | null;
  trial_ends_at?: string | null;
  trial_days_left?: number;
}

type Tier = "starter" | "professional";
type Interval = "month" | "year";
type Options = Record<Tier, Record<Interval, boolean>>;
type Step = NeedsCode & { path: string; body: object };

const TIERS: { tier: Tier; price: number; points: string[] }[] = [
  { tier: "starter", price: 499, points: ["users5", "products2000", "invoices200", "customers500"] },
  { tier: "professional", price: 1490, points: ["users20", "products25000", "invoicesAll", "reports"] },
];

/** The plan in one or two words, for a line in a list. */
export function usePlanName() {
  const t = useTranslations("plans");
  return (o: PlanInfo) =>
    o.plan === "ENTERPRISE" ? "Enterprise"
    : o.plan === "PRO" ? (o.plan_tier === "starter" ? "Starter" : "Professional")
    : o.trial_days_left ? t("trialName") : t("noPlan");
}

/** What the company pays for, the free trial, and the way to a plan. */
export function Plans({ org, isOwner, onChange }: { org: PlanInfo; isOwner: boolean; onChange: () => Promise<void> | void }) {
  const t = useTranslations("plans");
  const format = useFormatter();
  const name = usePlanName();
  const [options, setOptions] = useState<Options | null>(null);
  const [interval, setBillingInterval] = useState<Interval>("month");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [setup, setSetup] = useState(false);
  const [noOptions, setNoOptions] = useState(false);
  const pays = org.plan !== "FREE";

  useEffect(() => {
    if (!pays) api.get<Options>("/api/billing/options", { silent: true }).then(setOptions).catch(() => setNoOptions(true));
  }, [pays]);

  async function open(path: string, body: object, headers?: Record<string, string>) {
    const { url } = await api.post<{ url?: string }>(path, body, headers);
    if (!url) throw new Error(t("offline"));
    window.location.assign(url);
  }

  async function go(id: string, path: string, body: object = {}) {
    setBusy(id);
    setError(null);
    setStep(null);
    setSetup(false);
    try {
      await open(path, body);
    } catch (e) {
      const need = needsCode(e);
      if (need) setStep({ ...need, path, body });
      else if (needsSetup(e)) setSetup(true);
      // A subscription with a failed payment: the card is changed there, not bought again.
      else if ((e as { code?: string }).code === "SUBSCRIPTION_EXISTS") return go(id, "/api/billing/portal");
      else setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function startTrial() {
    setBusy("trial");
    setError(null);
    try {
      await api.post("/api/trial/start", { source: "settings" });
      toast.success(t("trialStarted"));
      await onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const days = org.trial_days_left ?? 0;
  const ends = org.trial_ends_at ? format.dateTime(new Date(org.trial_ends_at), { day: "numeric", month: "long" }) : "";
  const yearly = !!options && (options.starter.year || options.professional.year);
  const none = !!options && !Object.values(options).some((o) => o.month || o.year);

  return (
    <section className="vf-section p-6 space-y-5" aria-labelledby="plans-title">
      <h2 id="plans-title" className="text-[13px] font-semibold vf-text-1 flex items-center gap-2">
        <CreditCard className="h-4 w-4 vf-text-m" aria-hidden />{t("title")}
      </h2>

      <div>
        <p className="text-lg font-semibold vf-text-1">{name(org)}</p>
        <p className="text-sm vf-text-2">
          {pays ? t("paidText") : days ? t("trialText", { days, date: ends }) : org.trial_started_at ? t("trialOver") : t("noPlanText")}
        </p>
      </div>

      {!isOwner && <p className="text-sm vf-text-m">{t("ownerOnly")}</p>}

      {isOwner && pays && org.plan !== "ENTERPRISE" && (
        <button type="button" onClick={() => go("portal", "/api/billing/portal")} disabled={!!busy} className="vf-btn-ghost">
          {t(busy === "portal" ? "opening" : "manage")}
        </button>
      )}

      {isOwner && !pays && !org.trial_started_at && (
        <button type="button" onClick={startTrial} disabled={!!busy} className="vf-btn">
          {t(busy === "trial" ? "starting" : "startTrial")}
        </button>
      )}

      {isOwner && !pays && (
        <div className="space-y-3">
          {yearly && (
            <div role="group" aria-label={t("interval")} className="inline-flex rounded-lg border border-[var(--vf-border-strong)] p-0.5">
              {(["month", "year"] as const).map((x) => (
                <button key={x} type="button" aria-pressed={interval === x} onClick={() => setBillingInterval(x)}
                  className={cn("rounded-md px-3 h-9 text-xs font-semibold", interval === x ? "bg-[var(--vf-brand-primary)] text-white" : "vf-text-2")}>
                  {t(x)}
                </button>
              ))}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {TIERS.map(({ tier, price, points }) => {
              const can = options?.[tier][interval] ?? false;
              return (
                <div key={tier} className="rounded-xl border border-[var(--vf-border-strong)] p-4 flex flex-col gap-3">
                  <div>
                    <p className="font-semibold vf-text-1 capitalize">{tier}</p>
                    <p className="text-sm vf-text-2">{interval === "month" ? t("perMonth", { price: format.number(price) }) : t("yearPrice")}</p>
                  </div>
                  <ul className="space-y-1.5 flex-1">
                    {points.map((p) => (
                      <li key={p} className="flex gap-2 text-sm vf-text-2">
                        <Check className="h-4 w-4 mt-0.5 shrink-0 text-emerald-600" aria-hidden />{t(`points.${p}`)}
                      </li>
                    ))}
                  </ul>
                  <button type="button" disabled={!can || !!busy} className={tier === "professional" ? "vf-btn" : "vf-btn-ghost"}
                    onClick={() => go(tier, "/api/billing/checkout", { plan: tier, interval })}>
                    {busy === tier ? t("opening") : t("choose", { plan: tier === "starter" ? "Starter" : "Professional" })}
                  </button>
                </div>
              );
            })}
          </div>
          {none && <p className="text-sm vf-text-m">{t("notForSale")}</p>}
          {noOptions && <p role="alert" className="text-sm vf-text-m">{t("optionsFailed")}</p>}
        </div>
      )}

      {setup && <TurnOnSecondFactor />}
      {step && (
        <SecondFactorForm need={step} onCode={(headers) => open(step.path, step.body, headers)} />
      )}
      {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
    </section>
  );
}
