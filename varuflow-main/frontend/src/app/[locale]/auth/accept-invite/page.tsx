"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "@/i18n/navigation";

const MIN = 10;
const CONTROL = "block w-full rounded-md border border-gray-300 bg-white px-3 py-2.5 text-base text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#1a2332]";

/** Where the link in an invitation leads: the invited person chooses a password and is in. */
export default function AcceptInvitePage() {
  const t = useTranslations("invitePage");
  const router = useRouter();
  const [stage, setStage] = useState<"checking" | "ready" | "old">("checking");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // An invitation puts its login after the "#". The browser client expects another form, so it is read here.
    const hash = new URLSearchParams(location.hash.slice(1));
    const access_token = hash.get("access_token");
    const refresh_token = hash.get("refresh_token");
    if (!access_token || !refresh_token) return setStage("old");
    history.replaceState(null, "", location.pathname);
    createClient().auth.setSession({ access_token, refresh_token }).then(({ data, error }) => {
      if (error || !data.user) return setStage("old");
      setEmail(data.user.email ?? "");
      setCompany(String(data.user.user_metadata?.company_name ?? ""));
      setStage("ready");
    }, () => setStage("old"));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < MIN) return setError(t("short"));
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.updateUser({ password }).catch(() => ({ error: true }));
    if (error) {
      setError(t("failed"));
      return setBusy(false);
    }
    router.push("/dashboard");
  }

  return (
    <main className="flex min-h-screen justify-center bg-gray-50 px-4 py-16">
      <div className="w-full max-w-sm">
        <p className="mb-6 text-center text-2xl font-bold text-[#1a2332]">Varuflow</p>
        <div className="rounded-xl border bg-white p-6 shadow-sm sm:p-8">
          {stage === "checking" && <p role="status" className="text-sm text-gray-700">{t("checking")}</p>}
          {stage === "old" && <>
            <h1 className="text-xl font-semibold text-gray-900">{t("oldTitle")}</h1>
            <p className="mt-2 text-sm text-gray-700">{t("oldText")}</p>
          </>}
          {stage === "ready" && (
            <form noValidate onSubmit={submit} className="space-y-5">
              <div>
                <h1 className="text-xl font-semibold text-gray-900">{company ? t("title", { company }) : t("titlePlain")}</h1>
                <p className="mt-2 text-sm text-gray-700">{t("text", { email })}</p>
              </div>
              <input type="email" autoComplete="username" value={email} readOnly hidden />
              <div className="space-y-1">
                <label htmlFor="new-password" className="block text-sm font-medium text-gray-800">{t("password")}</label>
                <input id="new-password" type={show ? "text" : "password"} autoComplete="new-password" value={password}
                  onChange={(e) => setPassword(e.target.value)} aria-invalid={!!error} aria-describedby="new-password-note" className={CONTROL} />
                <p id="new-password-note" role={error ? "alert" : undefined} className={`text-sm ${error ? "text-red-700" : "text-gray-600"}`}>{error ?? t("rule")}</p>
              </div>
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />{t("show")}
              </label>
              <button type="submit" disabled={busy} className="h-12 w-full rounded-md bg-[#1a2332] font-semibold text-white hover:bg-[#2a3342] disabled:opacity-60">
                {t(busy ? "saving" : "go")}
              </button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
