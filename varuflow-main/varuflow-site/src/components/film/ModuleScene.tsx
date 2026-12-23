"use client";

/* What each module does, shown as a piece of its own screen with example data. Drawn finished; the movement (site.css,
   "Small screens") plays once when it is seen, and again when it, or the line it stands on, is pointed at or pressed. */
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { useLocale } from "next-intl";
import { SAMPLE, sampleTotals } from "@/content/sample-invoice";
import { asLocale } from "@/lib/links";
import { calm } from "@/components/motion/calm";
import { below, whenSeen } from "@/components/motion/seen";

const at = (s: number, more: Record<string, string | number> = {}) => ({ "--at": s, ...more }) as CSSProperties;
const Tick = () => <svg className="ui-tick" viewBox="0 0 20 20"><circle cx="10" cy="10" r="10" /><path className="s-draw" style={at(1.5)} d="M5.5 10.4l3 3 6-6.6" pathLength={1} /></svg>;

type Say = (sv: string, en: string) => string;
const SCREENS: Record<string, (t: Say, money: (ore: number) => string) => ReactNode> = {
  inventory: (t) => <>
    <header><b>{t("Lager Stockholm", "Stockholm warehouse")}</b><span>{t("3 av 312", "3 of 312")}</span></header>
    {([[t("Kaffe 500 g", "Coffee 500 g"), "24", 42, false], [t("Pappmugg 100-pack", "Paper cups 100-pack"), "180", 84, false], [t("Bryggfilter", "Coffee filters"), "6", 9, true]] as const).map(([name, count, part, low], i) => (
      <div className="ui-row s-row" key={name} style={at(0.1 + i * 0.12)}><span>{name}<i className="ui-bar"><i className="s-grow" style={at(0.5 + i * 0.12, { width: `${part}%`, background: low ? "#e23a12" : "#3a45f5" })} /></i></span><b className={low ? "ui-low" : undefined}>{count}</b></div>
    ))}
    <div className="ui-note s-pop" style={at(1.3)}>{t("Bryggfilter är under beställningspunkten", "Coffee filters are below the reorder point")}</div>
  </>,
  invoicing: (t, money) => { const { amounts, net, total } = sampleTotals(); return <>
    <header><b>{t("Faktura", "Invoice")} {SAMPLE.number}</b><span>{SAMPLE.customer}</span></header>
    {SAMPLE.lines.map((l, i) => <div className="ui-line s-row" key={l.vat} style={at(0.1 + i * 0.14)}><span>{l.item[t("sv", "en") as "sv" | "en"]}</span><span>{money(amounts[i])}</span></div>)}
    <div className="ui-line s-row" style={at(0.4)}><span>{t("Moms", "VAT")}</span><span>{money(total - net)}</span></div>
    <div className="ui-line ui-total s-row" style={at(0.6)}><b>{t("Att betala", "To pay")}</b><b>{money(total)}</b></div>
    <div className="ui-done s-pop" style={at(1.2)}><Tick />{t("E-fakturan är klar som fil", "The e-invoice file is ready")}</div>
  </>; },
  finance: (t) => <>
    <header><b>{t("Kassaflöde", "Cash flow")}</b><span>{t("Kommande 6 veckor", "Next 6 weeks")}</span></header>
    <div className="ui-bars">{[46, 60, 38, 72, 66, 90].map((h, i) => <span key={i}><i className="s-up" style={at(0.1 + i * 0.09, { height: `${h}%` })} /><i className="s-up out" style={at(0.18 + i * 0.09, { height: `${[30, 22, 44, 26, 34, 24][i]}%` })} /></span>)}</div>
    <div className="ui-key"><span><i style={{ background: "#3a45f5" }} />{t("In", "In")}</span><span><i style={{ background: "#b9c0e6" }} />{t("Ut", "Out")}</span></div>
    <div className="ui-note s-pop" style={at(1.1)}>{t("1 faktura har förfallit", "1 invoice is overdue")}</div>
  </>,
  pos: (t, money) => <>
    <header><b>{t("Kassa", "Till")}</b><span>{t("2 varor", "2 items")}</span></header>
    {SAMPLE.lines.map((l, i) => <div className="ui-line s-row" key={l.vat} style={at(0.1 + i * 0.35)}><span>{l.item[t("sv", "en") as "sv" | "en"]}</span><span>{money(l.price)}</span></div>)}
    <div className="ui-line ui-total s-row" style={at(0.8)}><b>{t("Summa", "Total")}</b><b>{money(SAMPLE.lines.reduce((a, l) => a + l.price, 0))}</b></div>
    <div className="ui-ways"><span className="on">Swish</span><span>{t("Kort", "Card")}</span><span>{t("Kontant", "Cash")}</span></div>
    <div className="ui-done s-pop" style={at(1.3)}><Tick />{t("Betald, lagret uppdaterat", "Paid, stock updated")}</div>
  </>,
  ai: (t) => <>
    <header><b>{t("Att göra i dag", "To do today")}</b><span>{t("1 av 3 klar", "1 of 3 done")}</span></header>
    {[[t("Beställ bryggfilter", "Order coffee filters"), t("Tar slut på torsdag", "Runs out on Thursday")], [t("Påminn Exempelbutiken", "Remind Exempelbutiken"), t("Fakturan förföll i går", "The invoice fell due yesterday")], [t("Se över priset på kaffe", "Review the price of coffee"), t("Marginalen sjunker", "The margin is shrinking")]].map(([what, why], i) => (
      <div className="ui-task s-row" key={what} style={at(0.1 + i * 0.16)}>{i ? <i className="ui-box" /> : <Tick />}<span><b>{what}</b>{why}</span></div>
    ))}
  </>,
  analytics: (t) => <>
    <header><b>{t("Kaffe 500 g", "Coffee 500 g")}</b><span>{t("Sålt och prognos", "Sold and forecast")}</span></header>
    <svg className="ui-chart" viewBox="0 0 300 120"><path d="M0 119H300M0 80H300M0 40H300" stroke="#e1e5f6" strokeWidth="1.5" /><path d="M176 0H300V119H176Z" fill="#eef0ff" />
      <path className="s-draw" style={at(0.1)} pathLength={1} d="M4 78C30 84 44 58 66 62S104 92 126 80S158 50 176 54" stroke="#171c4e" strokeWidth="4" fill="none" strokeLinecap="round" />
      <g className="s-wipe" style={at(1.1)}><path d="M176 54C204 60 214 36 238 38S276 26 296 16" stroke="#3a45f5" strokeWidth="4" strokeDasharray="1 9" fill="none" strokeLinecap="round" /></g><circle className="s-pop" style={at(1.9)} cx="238" cy="38" r="7" fill="#fff" stroke="#3a45f5" strokeWidth="4" /></svg>
    <div className="ui-note calm s-pop" style={at(2)}>{t("Beställ senast fredag", "Order by Friday")}</div>
  </>,
};

export function ModuleScene({ name, large = false }: { name: string; large?: boolean }) {
  const locale = asLocale(useLocale());
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const e = root.current!, line = e.closest("a") ?? e;
    let started = -Infinity;
    const run = (event?: Event) => { if (event?.type !== "pointerdown" && performance.now() - started < 3000) return; started = performance.now(); e.removeAttribute("data-run"); void e.offsetWidth; e.setAttribute("data-run", ""); };
    if (!calm() && below(e)) e.setAttribute("data-wait", "");
    const stop = whenSeen([e], () => { e.removeAttribute("data-wait"); run(); }, 0.6);
    line.addEventListener("pointerenter", run); if (large) e.addEventListener("pointerdown", run);
    return () => { stop(); line.removeEventListener("pointerenter", run); e.removeEventListener("pointerdown", run); };
  }, [large]);
  const money = (ore: number) => new Intl.NumberFormat(locale === "sv" ? "sv-SE" : "en-IE", { minimumFractionDigits: 2 }).format(ore / 100) + (locale === "sv" ? " kr" : "");
  return <div ref={root} className={large ? "scene big" : "scene"} data-world={name} aria-hidden="true"><div className="ui">{SCREENS[name]?.((sv, en) => (locale === "sv" ? sv : en), money)}</div></div>;
}
