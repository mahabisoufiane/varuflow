"use client";

/* One sheet of paper, three states: what was picked, what is billed, what is paid.
   All three are in the HTML; without JavaScript the finished invoice is shown. */
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { SAMPLE, sampleTotals } from "@/content/sample-invoice";
import { asLocale } from "@/lib/links";
import { calm } from "@/components/motion/calm";
import { below, whenSeen } from "@/components/motion/seen";

const Z = '.invoice .paper[data-step="0"]';
const NO_SCRIPT = `.invoice .step{display:none}${Z} :is(th.inv,td.inv){display:table-cell}${Z} :is(th.dlv,td.dlv,h2 .dlv,.paper-dates .dlv){display:none}`
  + `${Z} h2 .inv{display:inline}${Z} .paper-dates .inv{display:contents}${Z} :is(small.inv,.paper-foot>.inv){visibility:visible}${Z} .paper-foot>.dlv{visibility:hidden}`;

export function SampleSheet() {
  const t = useTranslations("sheet");
  const locale = asLocale(useLocale());
  const [step, setStep] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const tag = locale === "sv" ? "sv-SE" : "en-IE";
  const amount = (ore: number) => new Intl.NumberFormat(tag, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(ore / 100);
  const { amounts, net, vat, total } = sampleTotals();
  const due = locale === "sv" ? `${amount(total)} kr` : `SEK ${amount(total)}`;
  const n = SAMPLE.number;

  // The sheet comes out of the printer when it is reached, and is then signed. Without JavaScript it is simply there.
  useEffect(() => {
    const paper = root.current!.querySelector<HTMLElement>(".paper")!;
    if (calm() || !below(paper)) return;
    const foot = paper.querySelector<HTMLElement>(".sign")!;
    foot.setAttribute("data-wait", "");
    const stops = [whenSeen([paper], () => paper.classList.add("printed"), 0.25), whenSeen([foot], () => { foot.removeAttribute("data-wait"); foot.setAttribute("data-run", ""); }, 0.6)];
    return () => stops.forEach((stop) => stop());
  }, []);

  // After a press the stamp and the sum to pay are on screen. All states have the same layout, so they can be
  // measured at once; the page only moves if they are outside what can be seen.
  const press = () => {
    setStep((step + 1) % 3);
    if (step === 2) return;
    const find = (s: string) => root.current!.querySelector(s)!.getBoundingClientRect();
    const stamp = find(".paper-stamp"), total = find(".sums .due"), button = find(".step");
    // With the button too, when there is room for all three.
    const bar = 72 + 12, end = window.innerHeight - 12, all = [stamp, total, button], fits = Math.max(...all.map((r) => r.bottom)) - Math.min(...all.map((r) => r.top)) <= end - bar;
    const top = fits ? Math.min(stamp.top, button.top) : stamp.top, bottom = fits ? Math.max(total.bottom, button.bottom) : total.bottom;
    const move = top < bar ? top - bar : Math.max(0, Math.min(bottom - end, top - bar));
    if (move) window.scrollBy({ top: move, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  return (
    <div className="invoice" ref={root}>
      <noscript dangerouslySetInnerHTML={{ __html: `<style>${NO_SCRIPT}</style>` }} />
      <button type="button" className="button go step" onClick={press}>{t(["toInvoice", "toPaid", "again"][step])}</button>
      <p className="hidden-text" role="status">{step === 1 ? t("isInvoice", { n, total: due }) : step === 2 ? t("isPaid", { n }) : ""}</p>
      <article className="paper" data-step={step} aria-label={t("label")}>
        <div className="paper-head">
          <h2><span className="dlv">{t("note")}</span><span className="inv">{t("invoice")}</span> {n}</h2>
          <p>{t("example")}</p>
        </div>
        <div className="paper-who">
          <p><b>{SAMPLE.customer}</b>{SAMPLE.address}</p>
          <dl className="paper-dates">
            <div className="dlv"><dt>{t("delivered")}</dt><dd>{SAMPLE.date}</dd></div>
            <div className="inv"><dt>{t("invoiced")}</dt><dd>{SAMPLE.date}</dd></div>
            <div className="inv"><dt>{t("dueDate")}</dt><dd>{SAMPLE.due}</dd></div>
          </dl>
        </div>
        {/* The same three column widths in both states, so no line breaks differently and nothing moves. */}
        <table>
          <colgroup><col className="c-item" /><col /><col className="c-last" /></colgroup>
          <thead>
            <tr>
              <th scope="col">{t("item")}</th>
              <th scope="col" className="dlv">{t("qty")}</th><th scope="col" className="dlv">{t("picked")}</th>
              <th scope="col" className="inv">{t("vat")}</th><th scope="col" className="inv">{t("amount")}</th>
            </tr>
          </thead>
          <tbody>
            {SAMPLE.lines.map((l, i) => (
              <tr key={l.vat}>
                <th scope="row">{l.item[locale]}<small className="inv">{t("each", { qty: l.qty, unit: l.unit[locale], price: amount(l.price) })}</small></th>
                <td className="dlv">{l.qty} {l.unit[locale]}</td>
                <td className="dlv"><span className="tick" role="img" aria-label={t("yes")}>✓</span></td>
                <td className="inv">{l.vat} %</td>
                <td className="inv">{amount(amounts[i])}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="paper-stamp"><p className="dlv"><b>{t("remark")}</b> {t("remarkText")}</p><span aria-hidden="true">{t("stamp")}</span></div>
        <div className="paper-foot">
          <div className="sign dlv">{SAMPLE.signed.map((who, i) => (
            <div key={who.role} style={{ "--i": i } as React.CSSProperties}>
              <svg viewBox="0 0 150 44" aria-hidden="true">{who.pen.map((d) => <path key={d} d={d} pathLength={1} />)}</svg>
              <p>{t(who.role)} <b>{who.name}</b><span>{who.time}</span></p>
            </div>
          ))}</div>
          <div className="inv">
            <dl className="sums">
              <div><dt>{t("net")}</dt><dd>{amount(net)}</dd></div>
              {vat.map((v) => <div key={v.rate}><dt>{t("vatAt", { rate: v.rate })}</dt><dd>{amount(v.amount)}</dd></div>)}
              <div className="due"><dt>{t(step === 2 ? "paidSum" : "toPay")}</dt><dd>{due}</dd></div>
              <div className="ocr"><dt>OCR</dt><dd>{SAMPLE.ocr}</dd></div>
            </dl>
            <p className="seller">{t("seller", { name: SAMPLE.seller, vatNumber: SAMPLE.vatNumber })}</p>
          </div>
        </div>
      </article>
    </div>
  );
}
