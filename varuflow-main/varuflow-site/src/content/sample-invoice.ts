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
  /** Invented people. The signatures are drawn by hand, one stroke of the pen after the other. */
  signed: [
    { role: "pickedBy", name: "Sara Lind", time: "08:12", pen: [
      "M34 9C27 3 14 7 17 16C19 23 32 23 31 31C30 39 15 40 9 33",
      "M46 25C41 22 36 27 38 32C40 36 46 32 47 26C46 31 47 35 51 33C55 31 57 27 58 25C59 28 60 31 59 34C61 28 64 24 68 25C68 28 70 28 71 27C75 22 68 28 70 32C72 36 78 32 79 26C78 31 80 35 84 33C92 29 101 14 98 9C94 7 90 24 90 33C95 36 103 33 112 30C121 27 132 27 143 22"] },
    { role: "packedBy", name: "Omar Haddad", time: "08:40", pen: [
      "M27 8C14 8 7 20 10 29C13 38 28 35 32 24C35 14 28 6 21 11",
      "M38 32C40 28 41 25 42 24C43 27 42 30 42 33C44 28 47 24 49 24C50 27 48 30 49 33C52 27 55 24 57 25C58 29 56 33 60 33C65 32 65 25 71 25",
      "M80 7C78 17 76 27 73 38M97 5C95 16 92 27 91 37M69 24C80 20 92 19 104 18",
      "M104 27C99 25 95 30 97 33C100 36 104 30 105 26C104 31 106 35 111 32C118 27 126 30 145 25"] },
    { role: "received", name: "Johan Berg", time: "11:05", pen: [
      "M20 9C27 7 35 7 41 8M32 8C32 18 31 30 26 38C22 44 11 41 13 34C16 28 29 28 37 25",
      "M50 8C49 17 47 27 46 36M50 9C60 5 67 12 59 18C56 20 52 21 50 21C63 19 68 28 60 33C55 36 49 36 46 35",
      "M70 28C76 28 78 22 74 23C69 25 69 34 75 33C80 32 83 27 86 24C87 27 86 30 86 33C88 27 92 24 96 25",
      "M107 26C102 23 97 29 100 32C104 34 107 29 108 25C108 33 105 43 98 43C93 41 104 34 114 31C124 28 133 31 144 27"] },
  ] as { role: "pickedBy" | "packedBy" | "received"; name: string; time: string; pen: string[] }[],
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
