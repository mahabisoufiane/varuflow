"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";

export type NeedsCode = { methods: string[] };

/** The error of a request that wants the owner's 6-digit code first, or null when it is another error. */
export function needsCode(e: unknown): NeedsCode | null {
  const err = e as { code?: string; methods?: string[] } | null;
  return err?.code === "MFA_REQUIRED" && err.methods?.length ? { methods: err.methods } : null;
}

/** The owner must turn on two-factor login before this can be done. */
export const needsSetup = (e: unknown) => {
  const err = e as { code?: string; methods?: string[] } | null;
  return err?.code === "MFA_REQUIRED" && !err.methods?.length;
};

/** Checks the code with Supabase. The session is then trusted, so the same request can be sent again. */
export async function enterCode(code: string, methods: string[]): Promise<Record<string, string> | undefined> {
  if (!methods.includes("supabase")) return { "X-TOTP-Code": code };
  const supabase = createClient();
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw error;
  const factor = data.totp[0];
  if (!factor) return { "X-TOTP-Code": code };
  const { error: refused } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
  if (refused) throw refused;
  return undefined;
}

export function TurnOnSecondFactor() {
  const t = useTranslations("plans");
  return (
    <p role="alert" className="text-sm vf-text-2">
      {t("setupFirst")}{" "}
      <Link href="/settings/security" className="font-semibold underline underline-offset-4">{t("setupGo")}</Link>
    </p>
  );
}

/** Asks for the code, then runs `onCode` with the header that the request needs, if any. */
export function SecondFactorForm({ need, onCode }: {
  need: NeedsCode;
  onCode: (headers?: Record<string, string>) => Promise<void>;
}) {
  const t = useTranslations("plans");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setWrong(false);
    setFailed(null);
    try {
      let headers: Record<string, string> | undefined;
      try {
        headers = await enterCode(code, need.methods);
      } catch {
        setWrong(true);
        setCode("");
        return;
      }
      // The code was right. What goes wrong from here is something else, and says so itself.
      await onCode(headers);
    } catch (err) {
      if (needsCode(err) || (err as { code?: string }).code === "MFA_INVALID_CODE") {
        setWrong(true);
        setCode("");
      } else setFailed((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <label htmlFor="second-factor" className="text-sm font-medium vf-text-1 block">{t("codeTitle")}</label>
      <p className="text-xs vf-text-m">{t("codeText")}</p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id="second-factor"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          autoFocus
          aria-invalid={wrong}
          aria-describedby={wrong ? "second-factor-wrong" : undefined}
          className="vf-input w-32"
        />
        <button type="submit" disabled={busy || code.length !== 6} className="vf-btn">
          {t(busy ? "checking" : "codeGo")}
        </button>
      </div>
      {wrong && <p id="second-factor-wrong" role="alert" className="text-xs text-red-500">{t("codeWrong")}</p>}
      {failed && <p role="alert" className="text-xs text-red-500">{failed}</p>}
    </form>
  );
}
