"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import { AuthDone, AuthPage, BackToSignIn, ResendButton, isEmail } from "@/components/auth/AuthKit";

export default function VerifyEmailPage() {
  const t = useTranslations("auth");
  const given = useSearchParams().get("email") ?? "";
  const email = isEmail(given) ? given.trim() : "";
  return (
    <AuthPage title={t("signupTitle")} lead={t("signupLead")}>
      <AuthDone still icon="mail" title={t("checkInboxTitle")}>
        <p>{email ? t("checkInboxSubtitle", { email }) : t("checkInboxNoAddress")}</p>
        <p>{t("spamHint")}</p>
        {email && <ResendButton send={() => createClient().auth.resend({ type: "signup", email })} />}
        <Link href="/auth/signup" className="auth-quiet">{t("signUpAgain")}</Link>
        <BackToSignIn />
      </AuthDone>
    </AuthPage>
  );
}
