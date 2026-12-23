"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import { AuthDone, AuthError, AuthPage, GoButton, NewPasswordField, focusFirst, passwordOk } from "@/components/auth/AuthKit";

/* The link works once. This remembers, in this tab only, that it has been checked,
   so changing the language does not ask for a new one. */
const CHECKED = "vf-reset-link-checked";
/* A link that is too old, already used or opened in another browser gives no answer at all. */
const PATIENCE = 8000;

export default function ResetPasswordPage() {
  const t = useTranslations();
  const locale = useLocale();
  const supabase = createClient();
  const [stage, setStage] = useState<"checking" | "ready" | "expired" | "done">("checking");
  const [password, setPassword] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const client = createClient();
    const ready = () => { sessionStorage.setItem(CHECKED, "1"); setStage("ready"); };
    const { data: { subscription } } = client.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") ready();
      else if (event === "INITIAL_SESSION" && session && sessionStorage.getItem(CHECKED)) ready();
    });
    const refused = /[?#&]error(_code)?=/.test(location.search + location.hash);
    const timer = setTimeout(() => setStage((s) => (s === "checking" ? "expired" : s)), refused ? 0 : PATIENCE);
    return () => { subscription.unsubscribe(); clearTimeout(timer); };
  }, []);

  const problem = !password ? t("auth.noPassword") : passwordOk(password) ? "" : t("auth.passwordNeeds");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTried(true);
    setError(null);
    if (!focusFirst(e.currentTarget, { password: problem })) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) return setError(t(/different from the old|same.password/i.test(error.message) ? "auth.samePassword" : "errors.serverError"));
      sessionStorage.removeItem(CHECKED);
      setStage("done");
      setTimeout(() => window.location.assign(`/${locale}/dashboard`), 2000);
    } catch {
      setError(t("errors.networkError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthPage title={t("auth.resetPasswordTitle")} lead={t("auth.resetPasswordLead")}>
      {stage === "checking" && (
        <p className="auth-wait" role="status"><i className="auth-turn" aria-hidden="true" />{t("auth.verifyingLink")}</p>
      )}
      {stage === "expired" && (
        <AuthDone icon="stop" title={t("auth.linkExpiredTitle")}>
          <p>{t("auth.linkExpiredText")}</p>
          <Link href="/auth/forgot-password" className="auth-quiet">{t("auth.newLink")}</Link>
        </AuthDone>
      )}
      {stage === "done" && (
        <AuthDone icon="check" title={t("auth.passwordUpdatedTitle")}>
          <p>{t("auth.passwordUpdatedSubtitle")}</p>
        </AuthDone>
      )}
      {stage === "ready" && (
        <div className="auth-inner">
          <form className="auth-form" onSubmit={submit} noValidate>
            <NewPasswordField label={t("auth.newPassword")} value={password} problem={tried ? problem : ""} onChange={setPassword} />
            {error && <AuthError>{error}</AuthError>}
            <GoButton busy={busy}>{t("auth.setNewPassword")}</GoButton>
          </form>
        </div>
      )}
    </AuthPage>
  );
}
