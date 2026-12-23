"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import BankIDButton from "@/components/auth/BankIDButton";
import { AuthError, AuthField, AuthPage, GoButton, OtherWays, focusFirst, isEmail, typed } from "@/components/auth/AuthKit";

function safeNext(raw: string | null): string {
  // Read the way the browser will: it drops tabs and line breaks, so a check of the text alone is not enough.
  const plain = (raw ?? "").replace(/[\u0000-\u0020]/g, "");
  if (!/^\/(?![/\\])/.test(plain)) return "/dashboard";
  const here = "https://varuflow.invalid", url = new URL(plain, here);
  return url.origin === here ? url.pathname + url.search + url.hash : "/dashboard";
}

function loginProblem(message: string) {
  const m = message.toLowerCase();
  if (m.includes("invalid login") || m.includes("invalid credentials") || m.includes("wrong password")) return "errors.invalidCredentials";
  if (m.includes("email not confirmed")) return "errors.emailNotConfirmed";
  if (m.includes("too many") || m.includes("rate limit")) return "errors.accountLocked";
  if (m.includes("network") || m.includes("fetch")) return "errors.networkError";
  return "errors.serverError";
}

export default function LoginPage() {
  const t = useTranslations();
  const supabase = createClient();
  const searchParams = useSearchParams();
  const next = safeNext(searchParams.get("next"));

  const [email, setEmail] = useState(typed.email);
  const [password, setPassword] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [away, setAway] = useState(false); // on the way to Google or Microsoft
  // The callback sends people here when a confirmation or sign-in link did not work.
  const [error, setError] = useState<string | null>(searchParams.get("error") === "auth_callback_failed" ? t("auth.callbackFailed") : null);

  const problems: Record<string, string> = {
    email: !email.trim() ? t("auth.noEmail") : isEmail(email) ? "" : t("auth.badEmail"),
    password: password ? "" : t("auth.enterPassword"),
  };
  const shown = (field: string) => (tried ? problems[field] : "");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTried(true);
    setError(null);
    if (!focusFirst(e.currentTarget, problems)) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (!error) return window.location.assign(next); // stays busy until the next page is there
      setError(t(loginProblem(error.message)));
    } catch {
      setError(t("errors.networkError"));
    }
    setBusy(false);
  }

  return (
    <AuthPage title={t("auth.login")} lead={t("auth.loginDescription")}>
      <div className="auth-inner">
        <OtherWays disabled={busy} onBusy={(b) => { setAway(b); if (b) setError(null); }} onProblem={(m) => setError(t(m === null ? "errors.networkError" : loginProblem(m)))}>
          {(off) => <BankIDButton disabled={off} />}
        </OtherWays>
        <div className="auth-or">{t("auth.orWithEmail")}</div>
        <form className="auth-form" onSubmit={submit} noValidate>
          <AuthField name="email" type="email" inputMode="email" autoComplete="email" data-testid="email-input" label={t("auth.email")} value={email}
            problem={shown("email")} onChange={(v) => { setEmail(v); typed.email = v; }} />
          <AuthField name="password" type="password" autoComplete="current-password" data-testid="password-input" label={t("auth.password")} value={password}
            problem={shown("password")} onChange={setPassword} />
          <p className="auth-forgot">
            <Link href="/auth/forgot-password" className="auth-link">{t("auth.forgotPassword")}</Link>
          </p>
          {error && <AuthError>{error}</AuthError>}
          <GoButton busy={busy} disabled={away} data-testid="login-button">{t("auth.login")}</GoButton>
        </form>
        <p className="auth-small">
          {t("auth.noAccount")} <Link href="/auth/signup" className="auth-link">{t("auth.signup")}</Link>
        </p>

        {/* Dev bypass — only visible when Supabase is not configured (local Docker dev) */}
        {!process.env.NEXT_PUBLIC_SUPABASE_URL && (
          <div className="auth-dev">
            Dev mode: Supabase is not configured. The backend signs in by itself with ALLOW_DEV_BYPASS=true.{" "}
            <a href="/dashboard" className="auth-link">Enter as Dev Owner</a>
          </div>
        )}
      </div>
    </AuthPage>
  );
}
