import type { Module } from "./types";

export const pos: Module = {
  slug: "pos",
  gate: "pos",
  name: { sv: "Kassa (POS)", en: "Point of sale" },
  description: {
    sv: "Kassa i helskärm med streckkodsskanner, kopplad direkt till lagret. Du väljer Swish, kort eller kontant.",
    en: "A full-screen till with barcode scanning, tied straight to your stock. You choose Swish, card or cash.",
  },
  valueProp: {
    sv: "En kassa som kan din butik. Skanna, välj hur kunden betalar, och lagret räknas ner i samma sekund.",
    en: "A till that knows your store. Scan, choose how the customer pays, and stock counts down the same second.",
  },
  capabilities: [
    {
      title: { sv: "Skanner utan krångel", en: "Scanners that just work" },
      description: { sv: "USB- och Bluetooth-skannrar fungerar direkt — eller använd kameran på en surfplatta.", en: "USB and Bluetooth scanners work out of the box — or use the camera on a tablet." },
    },
    {
      title: { sv: "Swish, kort och kontant", en: "Swish, card and cash" },
      description: { sv: "Swish och kort tar du i din egen app eller terminal, och kassan noterar hur kunden betalade. Växel räknas ut och kvittot blir en PDF.", en: "You take Swish and card in your own app or terminal, and the till notes how the customer paid. Change is worked out and the receipt is a PDF." },
    },
    {
      title: { sv: "Z-rapporter och återköp", en: "Z-reports and refunds" },
      description: { sv: "Dagsavslut med Z-rapport, och återköp som återför lagret till rätt lagerställe.", en: "End-of-day Z-reports, and refunds that restore stock to the right warehouse." },
    },
    {
      title: { sv: "Inte ett certifierat kassaregister", en: "Not a certified cash register" },
      description: { sv: "Säljer du mot kontant betalning eller kort till privatpersoner behöver du ofta ett certifierat kassaregister med kontrollenhet. Det är Varuflow inte. Fråga Skatteverket vad som gäller dig.", en: "If you sell to private persons for cash or card in Sweden, you often need a certified cash register with a control unit. Varuflow is not one. Ask the Swedish Tax Agency what applies to you." },
    },
  ],
  related: ["inventory", "finance"],
};
