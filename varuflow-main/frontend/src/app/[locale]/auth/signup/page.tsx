"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  AuthDone, AuthError, AuthField, AuthPage, BackToSignIn, GoButton, NewPasswordField, OtherWays, ResendButton,
  focusFirst, isEmail, passwordOk, typed,
} from "@/components/auth/AuthKit";

// Allowlist plan values — never pass raw URL params to redirect paths
const VALID_PLANS = new Set(["starter", "pro", "professional", "enterprise", "free"]);

function signupProblem(message: string) {
  const m = message.toLowerCase();
  if (m.includes("already registered") || m.includes("already in use") || m.includes("email taken")) return "errors.emailTaken";
  if (m.includes("password")) return "auth.passwordRefused";
  if (m.includes("rate limit") || m.includes("security purposes") || m.includes("too many")) return "errors.accountLocked";
  if (m.includes("network") || m.includes("fetch")) return "errors.networkError";
  return "errors.serverError";
}

const MAILBOXES: [RegExp, string, string][] = [
  [/@gmail\.com$/i, "https://mail.google.com", "openGmail"],
  [/@(outlook|hotmail|live)\./i, "https://outlook.live.com", "openOutlook"],
];

export default function SignupPage() {
  const t = useTranslations();
  const locale = useLocale();
  const supabase = createClient();
  const rawPlan = (useSearchParams().get("plan") ?? "").toLowerCase();
  const plan = VALID_PLANS.has(rawPlan) ? rawPlan : "";
  const next = `/${locale}/onboarding${plan ? `?plan=${plan}` : ""}`;
  // The callback keeps its one known address; the language travels in `next`.
  const options = () => ({ emailRedirectTo: `${location.origin}/en/auth/callback?next=${encodeURIComponent(next)}` });

  const [name, setName] = useState(typed.name);
  const [email, setEmail] = useState(typed.email);
  const [password, setPassword] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [away, setAway] = useState(false); // on the way to Google or Microsoft
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState("");

  const problems: Record<string, string> = {
    name: name.trim() ? "" : t("auth.noName"),
    email: !email.trim() ? t("auth.noEmail") : isEmail(email) ? "" : t("auth.badEmail"),
    password: !password ? t("auth.noPassword") : passwordOk(password) ? "" : t("auth.passwordNeeds"),
  };
  const shown = (field: string) => (tried ? problems[field] : "");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTried(true);
    setError(null);
    if (!focusFirst(e.currentTarget, problems)) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { full_name: name.trim() }, ...options() },
      });
      if (error) return setError(t(signupProblem(error.message)));
      // Where the project confirms addresses by itself there is no email to wait for.
      if (data.session) return window.location.assign(next);
      setPassword("");
      setSentTo(email.trim());
    } catch {
      setError(t("errors.networkError"));
    } finally {
      setBusy(false);
    }
  }

  const page = { title: t("auth.signupTitle"), lead: t("auth.signupLead") };

  if (sentTo) {
    const mailbox = MAILBOXES.find(([domain]) => domain.test(sentTo));
    return (
      <AuthPage {...page}>
        <AuthDone icon="mail" title={t("auth.checkInboxTitle")}>
          <p>{t("auth.checkInboxSubtitle", { email: sentTo })}</p>
          {mailbox && (
            <a href={mailbox[1]} target="_blank" rel="noopener noreferrer" className="auth-quiet">
              {t(`auth.${mailbox[2]}`)}
            </a>
          )}
          <ResendButton send={() => supabase.auth.resend({ type: "signup", email: sentTo, options: options() })} />
          <BackToSignIn />
        </AuthDone>
      </AuthPage>
    );
  }

  return (
    <AuthPage {...page}>
      <div className="auth-inner">
        <OtherWays disabled={busy} onBusy={(b) => { setAway(b); if (b) setError(null); }} onProblem={(m) => setError(t(m === null ? "errors.networkError" : signupProblem(m)))} />
        <div className="auth-or">{t("auth.orWithEmail")}</div>
        <form className="auth-form" onSubmit={submit} noValidate>
          <AuthField name="name" type="text" autoComplete="name" label={t("auth.yourName")} value={name} problem={shown("name")}
            onChange={(v) => { setName(v); typed.name = v; }} />
          <AuthField name="email" type="email" inputMode="email" autoComplete="email" label={t("auth.email")} value={email} problem={shown("email")}
            onChange={(v) => { setEmail(v); typed.email = v; }} />
          <NewPasswordField label={t("auth.password")} value={password} problem={shown("password")} onChange={setPassword} />
          {error && <AuthError>{error}</AuthError>}
          <GoButton busy={busy} disabled={away}>{t("auth.startTrial")}</GoButton>
        </form>
        <p className="auth-small">
          {t("auth.hasAccount")} <Link href="/auth/login" className="auth-link">{t("auth.login")}</Link>
        </p>
      </div>
    </AuthPage>
  );
}
