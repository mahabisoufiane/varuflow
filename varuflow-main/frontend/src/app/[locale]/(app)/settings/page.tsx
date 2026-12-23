"use client";

import { api } from "@/lib/api-client";
import { Label } from "@/components/ui/label";
import { Plans, usePlanName, type PlanInfo } from "@/components/billing/Plans";
import { SecondFactorForm, TurnOnSecondFactor, needsCode, needsSetup, type NeedsCode } from "@/components/billing/SecondFactor";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { cx } from "@/lib/cx";
import styles from "./page.module.scss";
import { Check, Link2, Link2Off, LogOut, RefreshCw, UserPlus, Trash2, Bell, Smartphone, Shield, Settings2, ChevronDown } from "lucide-react";
import { Link } from "@/i18n/navigation";

interface Org extends PlanInfo { id: string; name: string; org_number: string | null; vat_number: string | null; address: string | null; payment_details: string | null; invoice_email: string | null; }
interface Me     { email: string; role: string; organization: Org; allowed_modules: string[]; plan_modules: string[]; }
interface Member { id: string; user_id: string; email: string | null; role: string; created_at: string; }
interface MemberModules { member_id: string; access_mode: string; assigned_modules: string[]; plan_modules: string[]; }

type Tab = "account" | "team" | "billing" | "integrations" | "notifications";

function Card({ children, className, noPad }: { children: React.ReactNode; className?: string; noPad?: boolean }) {
  return (
    <div className={cn("vf-section", noPad ? "" : "p-6 space-y-4", className)}
      >
      {children}
    </div>
  );
}

function FieldRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-medium vf-text-m">{label}</label>
      <div className="vf-input opacity-60 pointer-events-none select-none">{value}</div>
    </div>
  );
}

export default function SettingsPage() {
  const [me, setMe]           = useState<Me | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [myId, setMyId]       = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab]         = useState<Tab>("account");
  const t        = useTranslations("account");
  const format   = useFormatter();
  const planName = usePlanName();
  const supabase = createClient();
  const params   = useParams<{ locale: string }>();
  const locale   = params?.locale ?? "en";

  const [displayName,   setDisplayName]   = useState("");
  const [nameSaving,    setNameSaving]    = useState(false);
  const [nameOk,        setNameOk]        = useState(false);

  const [companyForm, setCompanyForm]     = useState({ company_name: "", org_number: "", vat_number: "", address: "", payment_details: "", invoice_email: "" });
  const [companySaving, setCompanySaving] = useState(false);
  const [companyOk, setCompanyOk]         = useState(false);
  const [companyError, setCompanyError]   = useState<string | null>(null);

  const [pwForm, setPwForm]   = useState({ next: "", confirm: "" });
  const [pwSaving, setPwSaving] = useState(false);
  const [pwOk, setPwOk]       = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole]   = useState("MEMBER");
  const [inviting, setInviting]       = useState(false);
  const [inviteOk, setInviteOk]       = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [loadError, setLoadError]     = useState<string | null>(null);
  // A team change that waits for the owner's two-factor code.
  const [setup, setSetup] = useState(false);
  const [waiting, setWaiting] = useState<{ need: NeedsCode; again: () => Promise<void> } | null>(null);

  async function teamChange(run: () => Promise<void>) {
    setInviteError(null);
    setWaiting(null);
    setSetup(false);
    try {
      await run();
    } catch (e: unknown) {
      const need = needsCode(e);
      if (need) setWaiting({ need, again: run });
      else if (needsSetup(e)) setSetup(true);
      else setInviteError((e as Error).message);
    }
  }

  // Module assignment UI state
  const [modulePanel, setModulePanel]         = useState<string | null>(null); // member ID
  const [memberModuleData, setMemberModuleData] = useState<Record<string, MemberModules>>({});
  const [moduleEdits, setModuleEdits]         = useState<Record<string, string[]>>({}); // memberId → checked modules
  const [moduleAccessMode, setModuleAccessMode] = useState<Record<string, string>>({}); // memberId → ALL|RESTRICTED
  const [moduleSaving, setModuleSaving]       = useState(false);

  async function fetchMemberModules(memberId: string) {
    try {
      const data = await api.get<MemberModules>(`/api/team/${memberId}/modules`);
      setMemberModuleData(s => ({ ...s, [memberId]: data }));
      setModuleEdits(s => ({ ...s, [memberId]: data.assigned_modules }));
      setModuleAccessMode(s => ({ ...s, [memberId]: data.access_mode }));
    } catch (e: unknown) { toast.error((e as Error).message); }
  }

  async function handleSaveModules(memberId: string) {
    setModuleSaving(true);
    await teamChange(async () => {
      const mode = moduleAccessMode[memberId] ?? "ALL";
      await api.put(`/api/team/${memberId}/modules`, {
        modules: mode === "ALL" ? [] : (moduleEdits[memberId] ?? []),
        access_mode: mode,
      });
      toast.success(t("saved"));
      setModulePanel(null);
      setWaiting(null);
    });
    setModuleSaving(false);
  }

  function toggleModulePanel(memberId: string) {
    if (modulePanel === memberId) { setModulePanel(null); return; }
    setModulePanel(memberId);
    if (!memberModuleData[memberId]) fetchMemberModules(memberId);
  }

  async function loadMembers() {
    try { setMembers(await api.get<Member[]>("/api/team")); } catch {}
  }

  async function loadMe() {
    const meData = await api.get<Me>("/api/auth/me");
    const o = meData.organization;
    setMe(meData);
    setCompanyForm({
      company_name:    o.name,
      org_number:      o.org_number ?? "",
      vat_number:      o.vat_number ?? "",
      address:         o.address ?? "",
      payment_details: o.payment_details ?? "",
      invoice_email:   o.invoice_email ?? "",
    });
  }

  useEffect(() => {
    loadMe().catch((e: Error) => setLoadError(e.message)).finally(() => setLoading(false));
    // Not everyone may see the team. That must not empty the whole page.
    api.get<Member[]>("/api/team").then(setMembers).catch(() => {});
    if (/[?&]upgraded=1/.test(location.search)) setTab("billing");
    if (isSupabaseConfigured) {
      supabase.auth.getUser().then(({ data }) => {
        setDisplayName(data.user?.user_metadata?.full_name ?? "");
        setMyId(data.user?.id ?? null);
      });
    }
  }, []);

  async function handleName(e: React.FormEvent) {
    e.preventDefault(); setNameSaving(true); setNameOk(false);
    try {
      const { error } = await supabase.auth.updateUser({ data: { full_name: displayName } });
      if (error) throw error;
      setNameOk(true);
      setTimeout(() => setNameOk(false), 3000);
      toast.success(t("saved"));
    } catch { toast.error(t("notSaved")); }
    finally { setNameSaving(false); }
  }

  async function handleSettingsSignOut() {
    try {
      if (isSupabaseConfigured) await supabase.auth.signOut({ scope: "local" });
    } catch {}
    window.location.href = `/${locale}/auth/login`;
  }

  function setC(f: string, v: string) { setCompanyForm(s => ({ ...s, [f]: v })); }

  async function handleCompany(e: React.FormEvent) {
    e.preventDefault(); setCompanySaving(true); setCompanyError(null); setCompanyOk(false);
    try {
      await api.put("/api/auth/org", {
        company_name: companyForm.company_name,
        org_number:   companyForm.org_number || null,
        vat_number:   companyForm.vat_number || null,
        address:      companyForm.address || null,
        payment_details: companyForm.payment_details || null,
        invoice_email:   companyForm.invoice_email || null,
      });
      setCompanyOk(true);
      setTimeout(() => setCompanyOk(false), 3000);
    } catch (e: unknown) { setCompanyError((e as Error).message); }
    finally { setCompanySaving(false); }
  }

  async function handlePassword(e: React.FormEvent) {
    e.preventDefault(); setPwError(null); setPwOk(false);
    if (pwForm.next !== pwForm.confirm) { setPwError(t("pwDiffer")); return; }
    if (pwForm.next.length < 10) { setPwError(t("pwShort")); return; }
    setPwSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: pwForm.next });
      if (error) throw new Error(t(/different|same/i.test(error.message) ? "pwSame" : "pwRefused"));
      setPwForm({ next: "", confirm: "" });
      setPwOk(true);
      setTimeout(() => setPwOk(false), 3000);
    } catch (e: unknown) { setPwError((e as Error).message); }
    finally { setPwSaving(false); }
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault(); setInviting(true); setInviteOk(false);
    await teamChange(async () => {
      await api.post("/api/team/invite", { email: inviteEmail, role: inviteRole, locale });
      setInviteEmail(""); setInviteOk(true); setWaiting(null);
      setTimeout(() => setInviteOk(false), 5000);
      await loadMembers();
    });
    setInviting(false);
  }

  function handleRemove(member: Member) {
    if (!confirm(t("removeAsk", { name: member.email ?? t("thisPerson") }))) return;
    return teamChange(async () => {
      await api.delete(`/api/team/${member.id}`);
      setWaiting(null);
      await loadMembers();
    });
  }

  function handleRoleChange(memberId: string, role: string) {
    return teamChange(async () => {
      await api.patch(`/api/team/${memberId}/role`, { role });
      setWaiting(null);
      await loadMembers();
    });
  }

  if (loading) return (
    <div className="space-y-4 max-w-2xl">
      <div className="h-8 w-32 skeleton rounded" />
      <div className="h-48 skeleton rounded-xl" />
    </div>
  );

  if (!me) return (
    <div className="max-w-2xl space-y-3">
      <h1 className="text-xl font-bold vf-text-1">{t("title")}</h1>
      <p role="alert" className="text-sm vf-text-2">{loadError}</p>
      <button type="button" onClick={() => location.reload()} className="vf-btn-ghost">{t("tryAgain")}</button>
    </div>
  );

  const isOwner = me.role === "OWNER";

  const TABS: { key: Tab; label: string }[] = [
    { key: "account",       label: t("tab.account") },
    { key: "team",          label: t("tab.team") },
    { key: "billing",       label: t("tab.billing") },
    { key: "integrations",  label: t("tab.integrations") },
    { key: "notifications", label: t("tab.notifications") },
  ];

  return (
    <div className="max-w-2xl space-y-6">

      {/* ── Header ─────────────────────────────────────────────────── */}
      <div>
        <h1 className="text-xl font-bold vf-text-1">{t("title")}</h1>
        <p className="text-xs vf-text-m mt-0.5">{t("subtitle")}</p>
      </div>

      {/* ── Tabs ───────────────────────────────────────────────────── */}
      <div className={styles.tabs}>
        {TABS.map(({ key, label }) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}
            className={cx(styles.tab, tab === key && styles.tabActive)}>
            {label}
          </button>
        ))}
      </div>

      {/* ── Account tab ────────────────────────────────────────────── */}
      {tab === "account" && (
        <>
          {/* Read-only account info */}
          <Card>
            <h2 className="text-[13px] font-semibold vf-text-1">{t("tab.account")}</h2>
            <FieldRow label={t("email")} value={me.email} />
            <div className="grid grid-cols-2 gap-4">
              <FieldRow label={t("role")} value={t(`roles.${me.role}`)} />
              <FieldRow label={t("plan")} value={planName(me.organization)} />
            </div>
          </Card>

          {/* Security & 2FA — links out to the dedicated MFA management page.
              Kept as a deep-link rather than an inline tab because the setup
              flow renders a QR code and needs more vertical space than the
              other tabs. See frontend/src/app/[locale]/(app)/settings/security. */}
          <Link href="/settings/security" className="block">
            <Card className="hover:opacity-90 transition-opacity cursor-pointer">
              <div className="flex items-center gap-3">
                <Shield className="h-5 w-5 vf-text-m" />
                <div className="flex-1">
                  <h2 className="text-[13px] font-semibold vf-text-1">{t("security")}</h2>
                  <p className="text-xs vf-text-m mt-0.5">{t("securityText")}</p>
                </div>
              </div>
            </Card>
          </Link>

          {/* Personal info */}
          <form onSubmit={handleName}>
            <Card>
              <h2 className="text-[13px] font-semibold vf-text-1">{t("personal")}</h2>
              <div className="space-y-1.5">
                <Label htmlFor="display_name" className="text-xs font-medium vf-text-2">{t("name")}</Label>
                <input id="display_name" value={displayName}
                  onChange={e => setDisplayName(e.target.value)}
                  placeholder={t("namePh")}
                  className="vf-input w-full" />
              </div>
              <div className="flex items-center gap-3">
                <button type="submit" disabled={nameSaving} className="vf-btn disabled:opacity-50">
                  {t(nameSaving ? "saving" : "save")}
                </button>
                {nameOk && (
                  <span className="flex items-center gap-1 text-sm text-emerald-400">
                    <Check className="h-4 w-4" />{t("saved")}
                  </span>
                )}
              </div>
            </Card>
          </form>

          {/* Company details */}
          <form onSubmit={handleCompany}>
            <Card>
              <h2 className="text-[13px] font-semibold vf-text-1">{t("company")}</h2>
              <p className="text-xs vf-text-m -mt-2">{t("companyText")}</p>
              {[
                { id: "company_name",    placeholder: "Svensson AB",                     required: true  },
                { id: "org_number",      placeholder: "556000-0000",                     required: false },
                { id: "vat_number",      placeholder: "SE556000000001",                  required: false },
                { id: "address",         placeholder: "Storgatan 1, 111 23 Stockholm",   required: false },
                { id: "payment_details", placeholder: "Bankgiro 123-4567",               required: false, hint: true },
                { id: "invoice_email",   placeholder: "faktura@svensson.se",             required: false, hint: true },
              ].map(({ id, placeholder, required, hint }) => (
                <div key={id} className="space-y-1.5">
                  <Label htmlFor={id} className="text-xs font-medium vf-text-2">{t(`fields.${id}`)}</Label>
                  <input id={id} required={required} readOnly={!isOwner} type={id === "invoice_email" ? "email" : "text"}
                    value={(companyForm as Record<string, string>)[id]}
                    onChange={e => setC(id, e.target.value)}
                    placeholder={placeholder}
                    aria-describedby={hint ? `${id}-hint` : undefined}
                    className="vf-input w-full" />
                  {hint && <p id={`${id}-hint`} className="text-xs vf-text-m">{t(`fields.${id}_hint`)}</p>}
                </div>
              ))}
              {companyError && (
                <p role="alert" className={cx("text-xs text-red-400 rounded-lg px-3 py-2", styles.errorMsg)}>
                  {companyError}
                </p>
              )}
              <div className="flex items-center gap-3">
{isOwner ? <button type="submit" disabled={companySaving} className="vf-btn disabled:opacity-50">
                  {t(companySaving ? "saving" : "save")}
                </button> : <p className="text-xs vf-text-m">{t("companyOwner")}</p>}
                {companyOk && (
                  <span className="flex items-center gap-1 text-sm text-emerald-400">
                    <Check className="h-4 w-4" />{t("saved")}
                  </span>
                )}
              </div>
            </Card>
          </form>

          {/* Change password */}
          <form onSubmit={handlePassword}>
            <Card>
              <h2 className="text-[13px] font-semibold vf-text-1">{t("password")}</h2>
              {[
                { id: "next",    label: t("pwNew"),   placeholder: t("pwNewPh") },
                { id: "confirm", label: t("pwAgain"), placeholder: "" },
              ].map(({ id, label, placeholder }) => (
                <div key={id} className="space-y-1.5">
                  <Label htmlFor={id} className="text-xs font-medium vf-text-2">{label}</Label>
                  <input id={id} type="password" required minLength={10}
                    value={(pwForm as Record<string, string>)[id]}
                    onChange={e => setPwForm(s => ({ ...s, [id]: e.target.value }))}
                    placeholder={placeholder}
                    className="vf-input w-full" />
                </div>
              ))}
              {pwError && (
                <p role="alert" className={cx("text-xs text-red-400 rounded-lg px-3 py-2", styles.errorMsg)}>
                  {pwError}
                </p>
              )}
              <div className="flex items-center gap-3">
                <button type="submit" disabled={pwSaving} className="vf-btn disabled:opacity-50">
                  {t(pwSaving ? "saving" : "password")}
                </button>
                {pwOk && (
                  <span className="flex items-center gap-1 text-sm text-emerald-400">
                    <Check className="h-4 w-4" />{t("saved")}
                  </span>
                )}
              </div>
            </Card>
          </form>

          {/* Data & privacy — owner-only link to GDPR page */}
          {isOwner && (
            <Card>
              <h2 className="text-[13px] font-semibold vf-text-1">{t("data")}</h2>
              <p className="text-xs vf-text-m -mt-2">
                {t("dataText")}
              </p>
              <div className="flex flex-wrap gap-2">
                <a
                  href={`/${locale}/settings/gdpr`}
                  className="vf-btn vf-btn-ghost inline-flex w-fit items-center gap-2"
                >
                  {t("dataGo")}
                </a>
                <a
                  href={`/${locale}/settings/audit`}
                  className="vf-btn vf-btn-ghost inline-flex w-fit items-center gap-2"
                >
                  {t("auditGo")}
                </a>
              </div>
            </Card>
          )}

          {/* Sign out */}
          <Card>
            <h2 className="text-[13px] font-semibold vf-text-1">{t("signOut")}</h2>
            <p className="text-xs vf-text-m -mt-2">{t("signOutText")}</p>
            <button
              onClick={handleSettingsSignOut}
              className="vf-btn-ghost inline-flex w-fit items-center gap-2 text-red-400 hover:text-red-300"
            >
              <LogOut className="h-4 w-4" />{t("signOut")}
            </button>
          </Card>
        </>
      )}

      {/* ── Team tab ───────────────────────────────────────────────── */}
      {tab === "team" && (
        <div className="space-y-6">
          <Card noPad>
            <div className={cx("px-6 py-4", styles.dividerBottom)}>
              <h2 className="text-[13px] font-semibold vf-text-1">{t("members")}</h2>
              <p className="text-xs vf-text-m mt-0.5">{t("memberCount", { count: members.length })}</p>
            </div>
            <div>
              {members.map((m, i) => {
                const isPanelOpen = modulePanel === m.id;
                const mdata = memberModuleData[m.id];
                const mode  = moduleAccessMode[m.id] ?? "ALL";
                const planMods = mdata?.plan_modules ?? [];
                const checked  = moduleEdits[m.id] ?? [];

                return (
                  <div key={m.id}>
                    <div
                      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-6 py-3.5"
                      style={{ borderBottom: (i < members.length - 1 || isPanelOpen) ? "1px solid var(--vf-divider)" : undefined }}>
                      <div>
                        <p className="text-[13px] font-medium vf-text-1 break-all">{m.email ?? t("noEmail")}{m.user_id === myId ? ` (${t("you")})` : ""}</p>
                        <p className="text-xs vf-text-m">{t("joined", { date: format.dateTime(new Date(m.created_at), { dateStyle: "medium" }) })}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {isOwner && m.user_id !== myId ? (
                          <select
                            value={m.role}
                            aria-label={t("roleOf", { name: m.email ?? t("thisPerson") })}
                            onChange={e => handleRoleChange(m.id, e.target.value)}
                            className="vf-input text-xs h-8 py-0 w-auto pr-7">
                            <option value="OWNER">{t("roles.OWNER")}</option>
                            <option value="ADMIN">{t("roles.ADMIN")}</option>
                            <option value="MEMBER">{t("roles.MEMBER")}</option>
                          </select>
                        ) : (
                          <span className={cx("rounded-full px-2.5 py-0.5 text-xs font-medium vf-text-m capitalize", styles.roleBadge)}>
                            {t(`roles.${m.role}`)}
                          </span>
                        )}
                        {/* Module assignment button — only for MEMBERs, only for owners/admins */}
                        {isOwner && m.role === "MEMBER" && (
                          <button
                            onClick={() => toggleModulePanel(m.id)}
                            className={cx(cn(
                              "h-7 flex items-center gap-1 px-2 rounded-lg text-[11px] font-medium transition-colors",
                              isPanelOpen
                                ? "bg-indigo-500/15 text-indigo-400"
                                : "vf-text-m hover:vf-text-2",
                            ), styles.iconBtn)}
                            title={t("modules")} aria-expanded={isPanelOpen}>
                            <Settings2 className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">{t("modules")}</span>
                            <ChevronDown className={cn("h-3 w-3 transition-transform", isPanelOpen && "rotate-180")} />
                          </button>
                        )}
                        {isOwner && m.user_id !== myId && (
                          <button onClick={() => handleRemove(m)} aria-label={t("remove", { name: m.email ?? t("thisPerson") })}
                            className={cx("h-7 w-7 flex items-center justify-center rounded-lg vf-text-m hover:text-red-400 transition-colors", styles.iconBtn)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Module assignment panel */}
                    {isPanelOpen && (
                      <div className="px-6 py-4 space-y-3"
                        style={{ background: "var(--vf-bg-elevated)", borderBottom: i < members.length - 1 ? "1px solid var(--vf-divider)" : undefined }}>
                        <div className="flex items-center gap-3">
                          <span className="text-[12px] font-medium vf-text-2">{t("access")}</span>
                          <div className={cx("flex rounded-lg overflow-hidden", styles.modeToggle)}>
                            {(["ALL", "RESTRICTED"] as const).map((opt) => (
                              <button key={opt} type="button" aria-pressed={mode === opt}
                                onClick={() => setModuleAccessMode(s => ({ ...s, [m.id]: opt }))}
                                className={cn(
                                  "px-3 py-1.5 text-[11px] font-semibold transition-colors",
                                  mode === opt ? "bg-indigo-500 text-white" : "vf-text-m hover:vf-text-2"
                                )}>
                                {t(opt === "ALL" ? "accessAll" : "accessSome")}
                              </button>
                            ))}
                          </div>
                        </div>

                        {mode === "RESTRICTED" && (
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {planMods.length === 0 && !mdata && (
                              <p className="text-xs vf-text-m col-span-3">{t("loading")}</p>
                            )}
                            {planMods.map((mod) => (
                              <label key={mod} className={cx(cn(
                                "flex items-center gap-2 rounded-lg px-3 py-2 cursor-pointer select-none text-[12px] transition-colors",
                                checked.includes(mod) ? "bg-indigo-500/10 text-indigo-400" : "vf-text-2 hover:bg-[var(--vf-hover)]"
                              ), styles.iconBtn)}>
                                <input type="checkbox"
                                  checked={checked.includes(mod)}
                                  onChange={() => setModuleEdits(s => ({
                                    ...s,
                                    [m.id]: checked.includes(mod)
                                      ? checked.filter(x => x !== mod)
                                      : [...checked, mod],
                                  }))}
                                  className="accent-indigo-500" />
                                <span>{t.has(`module.${mod}`) ? t(`module.${mod}`) : mod}</span>
                              </label>
                            ))}
                          </div>
                        )}

                        <div className="flex items-center gap-3 pt-1">
                          <button
                            onClick={() => handleSaveModules(m.id)}
                            disabled={moduleSaving}
                            className="vf-btn text-xs h-8 disabled:opacity-50">
                            {t(moduleSaving ? "saving" : "save")}
                          </button>
                          <button
                            onClick={() => setModulePanel(null)}
                            className="text-xs vf-text-m hover:vf-text-2 transition-colors">
                            {t("cancel")}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>

          {waiting && (
            <Card>
              <SecondFactorForm need={waiting.need} onCode={waiting.again} />
            </Card>
          )}
          {setup && <TurnOnSecondFactor />}
          {inviteError && <p role="alert" className="text-sm text-red-500">{inviteError}</p>}

          {isOwner && (
            <form onSubmit={handleInvite}>
              <Card>
                <h2 className="text-[13px] font-semibold vf-text-1 flex items-center gap-2">
                  <UserPlus className="h-4 w-4 text-indigo-400" />{t("invite")}
                </h2>
                <p className="text-xs vf-text-m">{t("inviteText")}</p>
                <div className="flex flex-wrap gap-3">
                  <input type="email" required aria-label={t("inviteEmail")} placeholder="kollega@foretag.se"
                    value={inviteEmail} onChange={e => setInviteEmail(e.target.value)}
                    className="vf-input flex-1 min-w-[12rem]" />
                  <select aria-label={t("role")} value={inviteRole} onChange={e => setInviteRole(e.target.value)}
                    className="vf-input w-auto">
                    <option value="MEMBER">{t("roles.MEMBER")}</option>
                    <option value="ADMIN">{t("roles.ADMIN")}</option>
                  </select>
                </div>
                <div className="flex items-center gap-3">
                  <button type="submit" disabled={inviting} className="vf-btn disabled:opacity-50">
                    {t(inviting ? "sending" : "inviteGo")}
                  </button>
                  {inviteOk && (
                    <span className="flex items-center gap-1 text-sm text-emerald-400">
                      <Check className="h-4 w-4" />{t("invited")}
                    </span>
                  )}
                </div>
              </Card>
            </form>
          )}
        </div>
      )}

      {tab === "billing"       && (
        <>
          <Plans org={me.organization} isOwner={isOwner} onChange={loadMe} />
          {isOwner && me.organization.plan !== "FREE" && (
            <Link href="/settings/billing" className="text-sm vf-text-2 underline underline-offset-4">{t("pauseGo")}</Link>
          )}
        </>
      )}
      {tab === "integrations"  && <IntegrationsTab />}
      {tab === "notifications" && <NotificationsTab />}
    </div>
  );
}

/* ── Integrations tab ────────────────────────────────────────────────────── */
function IntegrationsTab() {
  const t = useTranslations("account");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus]   = useState<{ connected: boolean; token_expiry?: string } | null>(null);
  const [syncing, setSyncing] = useState<"invoices" | "customers" | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get<{ connected: boolean; token_expiry?: string }>("/api/integrations/fortnox/status")
      .then(setStatus).catch(() => setStatus({ connected: false })).finally(() => setLoading(false));
  }, []);

  async function handleConnect() {
    setError(null);
    try {
      // Asked for with the login; a plain link to the server has none.
      const { url } = await api.post<{ url: string }>("/api/integrations/fortnox/connect", {});
      window.location.assign(url);
    } catch (e: unknown) {
      setError((e as { status?: number }).status === 503 ? t("fortnoxOff") : (e as Error).message);
    }
  }

  async function handleDisconnect() {
    if (!confirm(t("fortnoxAsk"))) return;
    try {
      await api.delete("/api/integrations/fortnox/disconnect");
      setStatus({ connected: false });
      toast.success(t("fortnoxGone"));
    } catch (e: unknown) { toast.error((e as Error).message); }
  }

  async function handleSync(type: "invoices" | "customers") {
    setSyncing(type);
    try {
      const res = await api.post<{ synced: number; errors: string[] }>(`/api/integrations/fortnox/sync-${type}`, {});
      if (res.errors.length) toast.warning(t("syncedSome", { count: res.synced, errors: res.errors.length }));
      else toast.success(t("synced", { count: res.synced }));
    } catch (e: unknown) { toast.error((e as Error).message); }
    finally { setSyncing(null); }
  }

  return (
    <div className="space-y-4">
      <div className="vf-section p-6 space-y-5" >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className={cx("flex h-10 w-10 items-center justify-center rounded-xl", styles.brandCard)}>
              <span className="text-lg font-bold text-indigo-400">F</span>
            </div>
            <div>
              <h2 className="text-[13px] font-semibold vf-text-1">Fortnox</h2>
              <p className="text-xs vf-text-m">{t("fortnoxWhat")}</p>
            </div>
          </div>
          {loading ? (
            <div className="h-8 w-24 skeleton rounded-lg" />
          ) : status?.connected ? (
            <span className={cx("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-emerald-400", styles.statusConnected)}>
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse-dot" />{t("connected")}
            </span>
          ) : (
            <span className={cx("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium vf-text-m", styles.roleBadge)}>
              {t("notConnected")}
            </span>
          )}
        </div>

        {status?.connected ? (
          <div className="space-y-3">
            <p className="text-sm vf-text-2">
              {t("fortnoxOn")}
            </p>
            <div className="flex flex-wrap gap-2">
              <button disabled={syncing === "invoices"} onClick={() => handleSync("invoices")}
                className="vf-btn-ghost text-xs disabled:opacity-50">
                <RefreshCw className={cn("h-3.5 w-3.5", syncing === "invoices" ? "animate-spin" : "")} />
                {t(syncing === "invoices" ? "syncing" : "pushInvoices")}
              </button>
              <button disabled={syncing === "customers"} onClick={() => handleSync("customers")}
                className="vf-btn-ghost text-xs disabled:opacity-50">
                <RefreshCw className={cn("h-3.5 w-3.5", syncing === "customers" ? "animate-spin" : "")} />
                {t(syncing === "customers" ? "syncing" : "pullCustomers")}
              </button>
              <button onClick={handleDisconnect}
                className={cx("ml-auto inline-flex items-center gap-1.5 rounded-lg px-3 h-9 text-xs text-red-400 hover:bg-red-500/10 transition-colors", styles.disconnectBtn)}>
                <Link2Off className="h-3.5 w-3.5" />{t("disconnect")}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm vf-text-2">
              {t("fortnoxText")}
            </p>
            <button onClick={handleConnect} className="vf-btn">
              <Link2 className="h-4 w-4" />{t("fortnoxGo")}
            </button>
            {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Notifications tab ───────────────────────────────────────────────────── */
interface PushPrefs {
  push_stockout_enabled: boolean;
  push_overdue_enabled: boolean;
  push_portal_order_enabled: boolean;
}

function NotificationsTab() {
  const t = useTranslations("account");
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(
    typeof Notification === "undefined" ? "unsupported" : Notification.permission
  );
  const [requesting, setRequesting] = useState(false);
  const [prefs, setPrefs] = useState<PushPrefs | null>(null);
  const [savingKey, setSavingKey] = useState<keyof PushPrefs | null>(null);

  useEffect(() => {
    api.get<PushPrefs>("/api/notifications/preferences")
      .then(setPrefs)
      .catch(() => {/* signed-out or offline — leave null, render skeleton */});
  }, []);

  async function togglePref(key: keyof PushPrefs) {
    if (!prefs) return;
    const next = { ...prefs, [key]: !prefs[key] };
    // Optimistic: flip immediately so the UI feels snappy; revert on error.
    setPrefs(next);
    setSavingKey(key);
    try {
      const result = await api.put<PushPrefs>("/api/notifications/preferences", {
        [key]: next[key],
      });
      setPrefs(result);
    } catch {
      setPrefs(prefs);
      toast.error(t("notSaved"));
    } finally {
      setSavingKey(null);
    }
  }

  async function handleEnable() {
    if (typeof Notification === "undefined") return;
    setRequesting(true);
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === "granted") toast.success(t("pushOn"));
    } finally { setRequesting(false); }
  }

  const prefRows: { key: keyof PushPrefs; title: string; hint: string }[] = [
    { key: "push_overdue_enabled",      title: t("push.push_overdue_enabled"), hint: t("push.push_overdue_enabled_hint") },
    { key: "push_stockout_enabled",     title: t("push.push_stockout_enabled"), hint: t("push.push_stockout_enabled_hint") },
    { key: "push_portal_order_enabled", title: t("push.push_portal_order_enabled"), hint: t("push.push_portal_order_enabled_hint") },
  ];

  return (
    <div className="space-y-4">
      <div className="vf-section p-6 space-y-5" >
        <div className="flex items-center gap-3 mb-1">
          <div className={cx("flex h-9 w-9 items-center justify-center rounded-xl", styles.brandIcon)}>
            <Bell className="h-4 w-4 text-indigo-400" />
          </div>
          <div>
            <h2 className="text-[13px] font-semibold vf-text-1">{t("pushTitle")}</h2>
            <p className="text-xs vf-text-m">{t("pushText")}</p>
          </div>
        </div>

        {permission === "unsupported" && (
          <div className={cx("rounded-xl px-4 py-3 text-sm text-amber-300", styles.warningBanner)}>
            {t("pushNone")}
          </div>
        )}
        {permission === "granted" && (
          <div className={cx("flex items-center gap-3 rounded-xl px-4 py-3", styles.successBanner)}>
            <span className={cx("flex h-8 w-8 items-center justify-center rounded-full", styles.successIcon)}>
              <Check className="h-4 w-4 text-emerald-400" />
            </span>
            <div>
              <p className="text-sm font-semibold text-emerald-400">{t("pushOn")}</p>
              
            </div>
          </div>
        )}
        {permission === "denied" && (
          <div className={cx("rounded-xl px-4 py-3 text-sm text-red-400", styles.errorMsg)}>
            {t("pushBlocked")}
          </div>
        )}
        {permission === "default" && (
          <button onClick={handleEnable} disabled={requesting} className="vf-btn disabled:opacity-50">
            {t(requesting ? "loading" : "pushGo")}
          </button>
        )}

        <div className={cx("space-y-3 pt-2", styles.divider)}>
          <p className="text-xs font-semibold vf-text-2">
            {t("pushWhich")}
          </p>
          {prefs === null ? (
            <p className="text-xs vf-text-m">{t("loading")}</p>
          ) : (
            prefRows.map(({ key, title, hint }) => (
              <label
                key={key}
                className="flex items-start justify-between gap-4 cursor-pointer select-none"
              >
                <span className="flex-1">
                  <span className="text-sm vf-text-1 block">{title}</span>
                  <span className="text-xs vf-text-m">{hint}</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-label={title}
                  aria-checked={prefs[key]}
                  onClick={() => togglePref(key)}
                  disabled={savingKey === key}
                  className={cn(
                    "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors",
                    prefs[key] ? "bg-indigo-500" : "bg-white/10",
                    savingKey === key && "opacity-60",
                  )}
                >
                  <span
                    className={cn(
                      "inline-block h-4 w-4 transform rounded-full bg-white transition-transform",
                      prefs[key] ? "translate-x-4" : "translate-x-0.5",
                    )}
                  />
                </button>
              </label>
            ))
          )}
        </div>
      </div>

      <NightlySummaryCard />

      <div className="vf-section p-6 space-y-3" >
        <div className="flex items-center gap-3 mb-1">
          <div className={cx("flex h-9 w-9 items-center justify-center rounded-xl", styles.brandIcon)}>
            <Smartphone className="h-4 w-4 text-indigo-400" />
          </div>
          <h2 className="text-[13px] font-semibold vf-text-1">{t("install")}</h2>
        </div>
        <p className="text-sm vf-text-2">
          {t("installText")}
        </p>
        <p className="text-xs vf-text-m">
          {t("installChrome")}<br />
          {t("installSafari")}
        </p>
      </div>
    </div>
  );
}

/* ── Nightly summary (Item 21) ───────────────────────────────────────────── */
interface NightlySummarySettings {
  enabled: boolean;
  time: string; // "HH:MM", snapped server-side to a 15-min grid
}

function NightlySummaryCard() {
  const t = useTranslations("account");
  const n = useTranslations("settings.nightly_summary");
  const [state, setState] = useState<NightlySummarySettings | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get<NightlySummarySettings>("/api/notifications/nightly-summary")
      .then(setState)
      .catch(() => {/* non-owner or offline — render nothing gracefully */});
  }, []);

  async function save(patch: Partial<NightlySummarySettings>) {
    if (!state) return;
    const prev = state;
    const next = { ...state, ...patch };
    // Optimistic flip so the toggle feels instant.
    setState(next);
    setSaving(true);
    try {
      const saved = await api.put<NightlySummarySettings>(
        "/api/notifications/nightly-summary",
        patch,
      );
      setState(saved);
    } catch (e) {
      setState(prev);
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="vf-section p-6 space-y-4" >
      <div className="flex items-center gap-3 mb-1">
        <div className={cx("flex h-9 w-9 items-center justify-center rounded-xl", styles.brandIcon)}>
          <Bell className="h-4 w-4 text-indigo-400" />
        </div>
        <div>
          <h2 className="text-[13px] font-semibold vf-text-1">{n("title")}</h2>
          <p className="text-xs vf-text-m">
            {n("description")}
          </p>
        </div>
      </div>

      {state === null ? (
        <p className="text-xs vf-text-m">{t("loading")}</p>
      ) : (
        <>
          <label className="flex items-start justify-between gap-4 cursor-pointer select-none">
            <span className="flex-1">
              <span className="text-sm vf-text-1 block">{n("toggle_label")}</span>
              <span className="text-xs vf-text-m">{n("toggle_hint")}</span>
            </span>
            <button
              type="button"
              role="switch"
              aria-label={n("toggle_label")}
              aria-checked={state.enabled}
              onClick={() => save({ enabled: !state.enabled })}
              disabled={saving}
              className={cn(
                "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors",
                state.enabled ? "bg-indigo-500" : "bg-white/10",
                saving && "opacity-60",
              )}
            >
              <span
                className={cn(
                  "inline-block h-4 w-4 transform rounded-full bg-white transition-transform",
                  state.enabled ? "translate-x-4" : "translate-x-0.5",
                )}
              />
            </button>
          </label>

          <div className={cx("flex items-center gap-3 pt-3", styles.divider)}>
            <Label htmlFor="nightly-summary-time" className="text-sm vf-text-1 flex-1">
              {n("time_label")}
            </Label>
            <input
              id="nightly-summary-time"
              type="time"
              step={900 /* 15 min */}
              value={state.time}
              onChange={(e) => setState({ ...state, time: e.target.value })}
              onBlur={() => state && save({ time: state.time })}
              disabled={saving || !state.enabled}
              className="vf-input w-32"
            />
          </div>
          <p className="text-[11px] vf-text-m">
            {n("time_hint")}
          </p>
        </>
      )}
    </div>
  );
}
