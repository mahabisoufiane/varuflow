"use client";

/* The way of one order, drawn and moved here: no video file and no library.
   It runs while it is on screen, can be paused, and any chapter can be opened. With "reduce motion" it stands still
   until somebody presses play. Without JavaScript one picture is shown. */
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { SAMPLE, sampleTotals } from "@/content/sample-invoice";
import { asLocale } from "@/lib/links";
import { CHAPTERS, frame, LENGTH } from "./story";
import { Scenery } from "./Scenery";

const FIRST = CHAPTERS[0].still;

export function OrderFilm() {
  const t = useTranslations("film");
  const locale = asLocale(useLocale());
  const root = useRef<HTMLDivElement>(null);
  const time = useRef<number>(FIRST);
  const draw = useRef<(t: number) => void>(() => {});
  const [playing, setPlaying] = useState(false);
  const [chapter, setChapter] = useState(0);
  const first = frame(FIRST);

  useEffect(() => {
    const parts = new Map([...root.current!.querySelectorAll<SVGElement>("[data-part]")].map((e) => [e.dataset.part!, e]));
    const was = new Map<string, string>();
    const bars = [...root.current!.querySelectorAll<HTMLElement>("[data-bar]")];
    draw.current = (s) => {
      for (const [name, attributes] of Object.entries(frame(s))) for (const key in attributes) {
        const value = String(attributes[key]), id = name + key;
        if (was.get(id) !== value) { was.set(id, value); parts.get(name)?.setAttribute(key, value); }
      }
      let now = 0;
      CHAPTERS.forEach((c, i) => {
        const end = CHAPTERS[i + 1]?.at ?? LENGTH;
        if (s >= c.at) now = i;
        bars[i].style.transform = `scaleX(${Math.min(1, Math.max(0, (s - c.at) / (end - c.at)))})`;
      });
      setChapter(now);
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { draw.current(FIRST); return; }
    time.current = 0; draw.current(0);
    const start = requestAnimationFrame(() => setPlaying(true));
    return () => cancelAnimationFrame(start);
  }, []);

  useEffect(() => {
    if (!playing) return;
    let id = 0, last = 0, seen = true;
    const tick = (now: number) => {
      // A slow frame slows the film; it never jumps.
      time.current = (time.current + Math.min(0.05, last ? (now - last) / 1000 : 0)) % LENGTH;
      last = now; draw.current(time.current);
      id = seen ? requestAnimationFrame(tick) : 0;
    };
    const watch = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen && !id) { last = 0; id = requestAnimationFrame(tick); } });
    watch.observe(root.current!);
    id = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(id); watch.disconnect(); };
  }, [playing]);

  const open = (i: number) => { time.current = playing ? CHAPTERS[i].at : CHAPTERS[i].still; draw.current(time.current); };
  const total = new Intl.NumberFormat(locale === "sv" ? "sv-SE" : "en-IE", { minimumFractionDigits: 2 }).format(sampleTotals().total / 100);

  return (
    <div className="film" ref={root}>
      <noscript dangerouslySetInnerHTML={{ __html: "<style>.film-bar{display:none!important}</style>" }} />
      <div className="film-stage" role="img" aria-label={t("label")}>
        <Scenery first={first} words={{
          coffee: SAMPLE.lines[0].item[locale].split(" ")[0], pieces: `${SAMPLE.lines[0].qty} ${SAMPLE.lines[0].unit[locale]}`, stock: t("stock"), shop: SAMPLE.customer.replace(/ AB$/, ""),
          invoice: `${t("invoice")} ${SAMPLE.number}`, total: locale === "sv" ? `${total} kr` : `SEK ${total}`, paid: t("paidStamp"),
        }} />
      </div>
      <div className="film-bar">
        <button type="button" className="film-play" data-playing={playing} aria-label={t(playing ? "pause" : "play")} onClick={() => setPlaying(!playing)}><span aria-hidden="true" /></button>
        <ol>
          {CHAPTERS.map((c, i) => (
            <li key={c.id}>
              <button type="button" aria-current={chapter === i ? "step" : undefined} onClick={() => open(i)}>{t(`${c.id}.name`)}<i data-bar /></button>
            </li>
          ))}
        </ol>
      </div>
      <p className="film-says">{t(`${CHAPTERS[chapter].id}.text`)}</p>
    </div>
  );
}
