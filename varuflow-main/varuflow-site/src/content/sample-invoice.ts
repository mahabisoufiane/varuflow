// The sample order on the home page. Example company, goods and prices; nothing here is a real customer.
// Coffee is food: 6 % VAT from 1 April 2026 to 31 December 2027. Paper cups: 25 %.
import type { LocalizedText } from "./modules/types";

export interface SampleLine {
  item: LocalizedText;
  qty: number;
  unit: LocalizedText;
  /** Öre, so that no sum is ever rounded by accident. */
  price: number;
  vat: 6 | 25;
}

export const SAMPLE = {
  number: 1042,
  /** The number and its Luhn check digit. */
  ocr: "10421",
  date: "2026-12-01",
  due: "2026-12-31",
  seller: "Exempelgrossisten AB",
  vatNumber: "SE000000000001",
  customer: "Exempelbutiken AB",
  address: "Exempelgatan 2, Stockholm",
  lines: [
    { item: { sv: "Kaffe 500 g", en: "Coffee 500 g" }, qty: 24, unit: { sv: "st", en: "pcs" }, price: 6500, vat: 6 },
    { item: { sv: "Pappmugg 100-pack", en: "Paper cups, 100-pack" }, qty: 10, unit: { sv: "pkt", en: "packs" }, price: 8900, vat: 25 },
  ] as SampleLine[],
};

export function sampleTotals() {
  const amounts = SAMPLE.lines.map((l) => l.qty * l.price);
  const net = amounts.reduce((a, b) => a + b, 0);
  const vat = ([6, 25] as const).map((rate) => ({
    rate,
    amount: Math.round((SAMPLE.lines.reduce((a, l, i) => a + (l.vat === rate ? amounts[i] : 0), 0) * rate) / 100),
  }));
  return { amounts, net, vat, total: net + vat.reduce((a, v) => a + v.amount, 0) };
}
