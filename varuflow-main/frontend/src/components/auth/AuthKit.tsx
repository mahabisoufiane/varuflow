"use client";

// File: src/components/auth/AuthKit.tsx
// Purpose: The shared parts of the sign-up, sign-in and password pages
// Used by: src/app/[locale]/auth/*

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { signInWithGoogle, signInWithMicrosoft } from "@/lib/supabase/client";

/* What was typed is kept when the language is changed, which loads the page anew. Never the password. */
export const typed = { name: "", email: "" };

export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());

/** The service's "wait a moment" answers. */
export const tooSoon = (message: string) => /rate limit|too many|security purposes/i.test(message);

/** The same four rules the visitor sees under the field. */
export const passwordRules = (p: string) =>
  [
    ["reqLength", p.length >= 10],
    ["reqUppercase", /\p{Lu}/u.test(p)],
    ["reqLowercase", /\p{Ll}/u.test(p)],
    ["reqNumber", /[0-9]/.test(p)],
  ] as const;
export const passwordOk = (p: string) => passwordRules(p).every(([, met]) => met);

function LanguageSwitch() {
  const t = useTranslations("auth");
  const pathname = usePathname();
  const router = useRouter();
  const locale = useLocale();
  const query = Object.fromEntries(useSearchParams().entries());
  return (
    <div className="auth-lang" role="group" aria-label={t("language")}>
      {(["sv", "en"] as const).map((l) => (
        <button key={l} type="button" aria-pressed={locale === l} onClick={() => router.replace({ pathname, query }, { locale: l })}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

export function AuthPage({ title, lead, children }: { title: string; lead: string; children: React.ReactNode }) {
  return (
    <div className="auth-page">
      <div className="auth-top">
        <div className="auth-bar">
          <Link href="/" className="auth-wordmark">
            <svg viewBox="0 0 28 24" aria-hidden="true">
              <path fill="#ced4ff" d="M2 11h11v7H2zM1 19.5h26V21H1zM2 21h4v2H2zM12 21h4v2h-4zM22 21h4v2h-4z" />
              <path fill="#ffc933" d="M15 11h11v7H15zM8.5 3h11v7h-11z" />
            </svg>
            Varuflow
          </Link>
          <LanguageSwitch />
        </div>
        <h1>{title}</h1>
        <p>{lead}</p>
        {/* eslint-disable-next-line @next/next/no-img-element -- a 9 kB decoration, already in its final size */}
        <img className="auth-parcel" src="/auth/parcel.webp" alt="" width={168} height={168} />
      </div>
      <main className="auth-panel">{children}</main>
    </div>
  );
}

const Stop = () => (
  <svg viewBox="0 0 20 20" aria-hidden="true">
    <circle cx="10" cy="10" r="10" fill="#d6331a" />
    <path d="M10 5v6M10 14.4v.2" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
  </svg>
);

export function AuthError({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-error" role="alert" data-testid="auth-error-banner">
      <Stop />
      <span>{children}</span>
    </div>
  );
}

type FieldProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "placeholder"> & {
  name: string;
  label: string;
  value: string;
  problem?: string;
  onChange: (value: string) => void;
  hint?: string;
  "data-testid"?: string;
};
export function AuthField({ name, label, problem, hint, onChange, type, children, ...input }: FieldProps) {
  const t = useTranslations("auth");
  const [visible, setVisible] = useState(false);
  const id = `auth-${name}`;
  const secret = type === "password";
  return (
    <div className="auth-field" data-problem={problem ? "" : undefined}>
      <input
        {...input}
        id={id}
        name={name}
        type={secret && visible ? "text" : type}
        data-secret={secret || undefined}
        placeholder=" "
        aria-invalid={!!problem}
        aria-describedby={[problem && `${id}-problem`, hint].filter(Boolean).join(" ") || undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      <label htmlFor={id}>{label}</label>
      {secret && (
        <button type="button" className="auth-see" aria-label={t(visible ? "hidePassword" : "showPassword")} onClick={() => setVisible(!visible)}>
          {t(visible ? "hide" : "show")}
        </button>
      )}
      {children}
      {problem && (
        <span className="auth-problem" id={`${id}-problem`}>
          <Stop />
          {problem}
        </span>
      )}
    </div>
  );
}

/** A new password with its rules, which turn green as they are met. */
export function NewPasswordField(props: Omit<FieldProps, "name" | "type" | "autoComplete">) {
  const t = useTranslations("auth");
  return (
    <AuthField {...props} name="password" type="password" autoComplete="new-password" hint="auth-rules">
      <ul className="auth-rules" id="auth-rules">
        {passwordRules(props.value).map(([rule, met]) => (
          <li key={rule} data-met={met}>
            <i aria-hidden="true" />
            <span>
              {t(rule)}
              <span className="sr-only">{t(met ? "ruleMet" : "ruleMissing")}</span>
            </span>
          </li>
        ))}
      </ul>
    </AuthField>
  );
}

export function GoButton({ busy, disabled, children, ...rest }: { busy: boolean; disabled?: boolean; children: React.ReactNode; "data-testid"?: string }) {
  return (
    <button type="submit" className="auth-go" disabled={busy || disabled} aria-busy={busy} {...rest}>
      <span>{children}</span>
      <span aria-hidden="true">
        {busy ? (
          <i className="auth-turn" />
        ) : (
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3.5 10h13M11 4.5l5.5 5.5-5.5 5.5" />
          </svg>
        )}
      </span>
    </button>
  );
}

const GoogleMark = () => (
  <svg viewBox="0 0 18 18" aria-hidden="true">
    <path d="M17.64 9.205c0-.639-.057-1.252-.164-1.841H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615Z" fill="#4285F4" />
    <path d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18Z" fill="#34A853" />
    <path d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332Z" fill="#FBBC05" />
    <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58Z" fill="#EA4335" />
  </svg>
);
const MicrosoftMark = () => (
  <svg viewBox="0 0 18 18" aria-hidden="true">
    <path fill="#F25022" d="M0 0h8.5v8.5H0z" />
    <path fill="#7FBA00" d="M9.5 0H18v8.5H9.5z" />
    <path fill="#00A4EF" d="M0 9.5h8.5V18H0z" />
    <path fill="#FFB900" d="M9.5 9.5H18V18H9.5z" />
  </svg>
);

/** Google and Microsoft. `onProblem` gets the provider's message, or null when the network failed. */
export function OtherWays({
  disabled,
  onBusy,
  onProblem,
  children,
}: {
  disabled: boolean;
  onBusy: (busy: boolean) => void;
  onProblem: (message: string | null) => void;
  children?: (busy: boolean) => React.ReactNode;
}) {
  const t = useTranslations("auth");
  const [busy, setBusy] = useState<string | null>(null);
  // Coming back with the browser's Back button must not leave the buttons switched off.
  useEffect(() => {
    const back = (e: PageTransitionEvent) => { if (e.persisted) { setBusy(null); onBusy(false); } };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, [onBusy]);
  const start = async (name: string, signIn: typeof signInWithGoogle) => {
    setBusy(name);
    onBusy(true);
    try {
      const { error } = await signIn();
      if (!error) return; // on the way to the provider
      onProblem(error.message);
    } catch {
      onProblem(null);
    }
    setBusy(null);
    onBusy(false);
  };
  const off = disabled || !!busy;
  return (
    <div className="auth-with">
      <button type="button" disabled={off} aria-label={t("continueWithGoogle")} data-testid="google-login-button" onClick={() => start("google", signInWithGoogle)}>
        {busy === "google" ? <i className="auth-turn" /> : <GoogleMark />}
        Google
      </button>
      <button type="button" disabled={off} aria-label={t("continueWithMicrosoft")} onClick={() => start("microsoft", signInWithMicrosoft)}>
        {busy === "microsoft" ? <i className="auth-turn" /> : <MicrosoftMark />}
        Microsoft
      </button>
      {children?.(off)}
    </div>
  );
}

/** What replaces the form when it is done. It takes the focus, so a screen reader reads it out; not where it is there from the start (`still`). */
export function AuthDone({ icon, title, still, children }: { still?: boolean; icon: "mail" | "check" | "stop"; title: string; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!still) box.current?.focus(); }, [still]);
  const path = { mail: "M14 23h36v22H14zM14 24l18 13 18-13", check: "M19 33l9 9 17-19", stop: "M32 18v17M32 45v.5" }[icon];
  return (
    <div className="auth-inner auth-done" data-tone={icon} ref={box} tabIndex={-1}>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="32" />
        <path d={path} pathLength="1" />
      </svg>
      <h2>{title}</h2>
      {children}
    </div>
  );
}

/** "Didn't get it?" with an honest answer: sent again, or not. */
export function ResendButton({ send, label }: { send: () => Promise<{ error: { message: string } | null }>; label?: string }) {
  const t = useTranslations("auth");
  const [state, setState] = useState<"idle" | "busy" | "sent" | "failed">("idle");
  const press = async () => {
    setState("busy");
    try {
      const { error } = await send();
      setState(error && !tooSoon(error.message) ? "failed" : "sent");
    } catch {
      setState("failed");
    }
  };
  return (
    <>
      <div role="status">{state === "sent" && <p className="auth-said">{t("resent")}</p>}</div>
      {state === "failed" && <AuthError>{t("resendFailed")}</AuthError>}
      {state !== "sent" && (
        <button type="button" className="auth-quiet" disabled={state === "busy"} onClick={press}>
          {label ?? t("resendEmail")}
        </button>
      )}
    </>
  );
}

export function BackToSignIn() {
  const t = useTranslations("auth");
  return (
    <p className="auth-small">
      <Link href="/auth/login" className="auth-link">{t("backToSignIn")}</Link>
    </p>
  );
}

/** Puts the cursor in the first field that needs attention. */
export function focusFirst(form: HTMLFormElement, problems: Record<string, string | undefined>) {
  const first = Object.keys(problems).find((k) => problems[k]);
  if (first) (form.elements.namedItem(first) as HTMLInputElement | null)?.focus();
  return !first;
}
