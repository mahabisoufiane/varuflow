"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { AuthDone, AuthError, AuthField, AuthPage, BackToSignIn, GoButton, ResendButton, focusFirst, isEmail, tooSoon, typed } from "@/components/auth/AuthKit";

export default function ForgotPasswordPage() {
  const t = useTranslations();
  const supabase = createClient();
  const [email, setEmail] = useState(typed.email);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState("");

  const problem = !email.trim() ? t("auth.noEmail") : isEmail(email) ? "" : t("auth.badEmail");
  const send = (to: string) => supabase.auth.resetPasswordForEmail(to, { redirectTo: `${location.origin}/en/auth/reset-password` });

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTried(true);
    setError(null);
    if (!focusFirst(e.currentTarget, { email: problem })) return;
    setBusy(true);
    try {
      const { error } = await send(email.trim());
      // "Too soon" is only said about addresses that have an account, so the answer is the same as for any other.
      if (error && !tooSoon(error.message)) setError(t("errors.serverError"));
      else setSentTo(email.trim());
    } catch {
      setError(t("errors.networkError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthPage title={t("auth.forgotPasswordTitle")} lead={t("auth.forgotPasswordSubtitle")}>
      {sentTo ? (
        <AuthDone icon="mail" title={t("auth.resetLinkSentTitle")}>
          <p>{t("auth.resetLinkSentSubtitle", { email: sentTo })}</p>
          <ResendButton send={() => send(sentTo)} />
          <BackToSignIn />
        </AuthDone>
      ) : (
        <div className="auth-inner">
          <form className="auth-form" onSubmit={submit} noValidate>
            <AuthField name="email" type="email" inputMode="email" autoComplete="email" label={t("auth.email")} value={email} problem={tried ? problem : ""}
              onChange={(v) => { setEmail(v); typed.email = v; }} />
            {error && <AuthError>{error}</AuthError>}
            <GoButton busy={busy}>{t("auth.sendResetLink")}</GoButton>
          </form>
          <BackToSignIn />
        </div>
      )}
    </AuthPage>
  );
}
