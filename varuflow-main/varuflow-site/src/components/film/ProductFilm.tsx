"use client";

/* The film of one order: cartons are scanned and stacked, and the invoice unfolds. The picture is a rendered video without a
   word in it; the figures are real text on top, in the visitor's language, and follow the things in the picture.
   It plays while it is on screen and can be paused. The still is its first picture, so that nothing jumps; with "reduce
   motion" it is the finished pile, and the film waits for the button. */
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { SAMPLE, sampleTotals } from "@/content/sample-invoice";
import { asLocale } from "@/lib/links";
import { calm } from "@/components/motion/calm";
import { TRACK } from "./track";

const BEAT = 1.55, CARTONS = 5, LENGTH = 11.6, STOCK = 48;
/** Rendered twice: a wide one with room for the words on the left, a square one for phones. */
const SHAPES = { wide: { file: "/film/order-wide", ratio: 16 / 9 }, tall: { file: "/film/order-tall", ratio: 1 } };

export function ProductFilm() {
  const t = useTranslations("film");
  const locale = asLocale(useLocale());
  const root = useRef<HTMLDivElement>(null), video = useRef<HTMLVideoElement>(null);
  const asked = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState({ scanned: CARTONS, stacked: CARTONS, paid: true, quiet: true });

  useEffect(() => {
    const v = video.current!, e = root.current!;
    const still = calm(), shape = e.clientWidth < 800 ? "tall" : "wide", { file, ratio } = SHAPES[shape], track = TRACK[shape];
    const cards = [...e.querySelectorAll<HTMLElement>(".film-card")];
    v.src = file + (v.canPlayType('video/webm; codecs="vp9"') ? ".webm" : ".mp4");
    let id = 0, wanted = !still, last = "";
    const tick = () => {
      const s = v.currentTime % LENGTH, beat = Math.min(CARTONS, s / BEAT);
      // On the wide film the first card stands beside the scanner, clear of the words of the page.
      // The cards: which is shown, and where its thing is now. The picture fills the frame, so its edges may be cut off.
      const at = s / 0.2, i = Math.min(track.length - 2, Math.floor(at)), k = at - i;
      const W = e.clientWidth, H = e.clientHeight, w = Math.max(W, H * ratio), h = w / ratio;
      cards.forEach((card, c) => {
        const x = track[i][c * 2] + (track[i + 1][c * 2] - track[i][c * 2]) * k, y = track[i][c * 2 + 1] + (track[i + 1][c * 2 + 1] - track[i][c * 2 + 1]) * k;
        const left = Math.min(W - card.offsetWidth - 12, Math.max(12, x * w - (w - W) / 2 - [shape === "wide" ? -0.1 * w : card.offsetWidth / 2, card.offsetWidth + 26, -12][c]));
        card.style.transform = `translate(${left.toFixed(1)}px, ${(y * h - (h - H) - [shape === "wide" ? card.offsetHeight * -0.2 : card.offsetHeight + 18, -0.19 * h, card.offsetHeight * 0.2][c]).toFixed(1)}px)`;
      });
      const state = { scanned: Math.min(CARTONS, Math.floor(beat + (BEAT - 1.1) / BEAT)), stacked: Math.min(CARTONS, Math.floor(beat + 0.03)), paid: s > 8.9 && s < 10.05, quiet: s < 0.25 || s > 7.85 };
      const key = JSON.stringify(state);
      if (key !== last) { last = key; setNow(state); }
      id = v.paused ? 0 : requestAnimationFrame(tick);
    };
    const run = () => { e.dataset.ready = ""; if (!id) id = requestAnimationFrame(tick); setPlaying(true); }, stop = () => setPlaying(false);
    v.addEventListener("playing", run); v.addEventListener("pause", stop); v.addEventListener("seeked", tick);
    // Off screen it rests; a pause by the visitor is kept.
    const watch = new IntersectionObserver(([x]) => {
      if (x.isIntersecting) { if (wanted && !asked.current) v.play().catch(() => {}); } else if (!v.paused) { wanted = true; v.pause(); }
    });
    watch.observe(e);
    return () => { watch.disconnect(); cancelAnimationFrame(id); v.removeEventListener("playing", run); v.removeEventListener("pause", stop); v.removeEventListener("seeked", tick); };
  }, []);

  const toggle = () => { const v = video.current!; asked.current = !v.paused; if (v.paused) v.play().catch(() => {}); else v.pause(); };
  const number = new Intl.NumberFormat(locale === "sv" ? "sv-SE" : "en-IE", { minimumFractionDigits: 2 }).format(sampleTotals().total / 100);
  const total = locale === "sv" ? `${number} kr` : `SEK ${number}`;

  return (
    <div className="film" ref={root} role="group" aria-label={t("label")}>
      <picture>
        <source media="(min-width: 800px) and (prefers-reduced-motion: reduce)" srcSet="/film/order-wide-end.webp" />
        <source media="(prefers-reduced-motion: reduce)" srcSet="/film/order-tall-end.webp" />
        <source media="(min-width: 800px)" srcSet="/film/order-wide.webp" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/film/order-tall.webp" alt="" width={720} height={720} fetchPriority="high" />
      </picture>
      <video ref={video} muted loop playsInline preload="none" aria-hidden="true" tabIndex={-1} data-on={playing} />
      <div className="film-cards" data-live={playing}>
        <div className="film-card" data-show={!now.quiet}>
          <b>{t("order")} {SAMPLE.number}</b>
          <span className="film-count">{t("scanned", { n: Math.max(1, now.scanned), all: CARTONS })}</span>
          <span className="film-steps" aria-hidden="true">{Array.from({ length: CARTONS }, (_, i) => <i key={i} data-done={i < now.scanned} />)}</span>
        </div>
        <div className="film-card small" data-show={!now.quiet && now.stacked > 0}>
          <span>{t("stock")}</span>
          <b className="film-roll" key={now.stacked}>{STOCK - now.stacked}</b>
          <em key={`m${now.stacked}`}>−1</em>
        </div>
        <div className="film-card" data-show={now.paid}>
          <span>{t("invoice")} {SAMPLE.number}</span>
          <b className="film-sum">{total}</b>
          <span className="film-paid"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" /><path d="M5.5 10.4l3 3 6-6.6" pathLength={1} /></svg>{t("paid")}</span>
        </div>
      </div>
      <button type="button" className="film-play" data-playing={playing} aria-label={t(playing ? "pause" : "play")} onClick={toggle}><span aria-hidden="true" /></button>
    </div>
  );
}
