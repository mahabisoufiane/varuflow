"use client";

// GDPR consent banner. The ONLY localStorage use on the site (AGENTS.md).
// Analytics never load before explicit consent.
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";

const CONSENT_KEY = "varuflow-consent";

function loadAnalytics() {
  // TODO: replace with the real privacy-friendly analytics loader
  // (e.g. self-hosted Plausible/Umami script tag) once chosen.
  console.info("[analytics] placeholder loader — consent granted");
}

export function ConsentGate() {
  const t = useTranslations("consent");
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    const stored = localStorage.getItem(CONSENT_KEY);
    if (stored === "granted") loadAnalytics();
    if (stored === "granted" || stored === "denied") return;
    // Asked once the opening of the page has been passed, so that the question never lies on top of its buttons.
    // Nothing is loaded before the answer, so there is no hurry.
    const ask = () => {
      const opening = document.querySelector(".opening");
      if (opening && opening.getBoundingClientRect().bottom > window.innerHeight * 0.4) return;
      setAsking(true);
      window.removeEventListener("scroll", ask);
    };
    const first = requestAnimationFrame(ask);
    window.addEventListener("scroll", ask, { passive: true });
    return () => { cancelAnimationFrame(first); window.removeEventListener("scroll", ask); };
  }, []);

  const decide = (value: "granted" | "denied") => {
    localStorage.setItem(CONSENT_KEY, value);
    setAsking(false);
    if (value === "granted") loadAnalytics();
  };

  if (!asking) return null;

  return (
    <div role="region" aria-label={t("label")} className="consent">
      <p>{t("text")}</p>
      <button type="button" className="button line" onClick={() => decide("denied")}>{t("decline")}</button>
      <button type="button" className="button line" onClick={() => decide("granted")}>{t("accept")}</button>
    </div>
  );
}
