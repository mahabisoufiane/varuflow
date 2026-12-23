import type { Solution } from "./types";

export const restaurants: Solution = {
  slug: "restaurants",
  eyebrow: { sv: "Byggt för restauranger & kaféer", en: "Built for restaurants & cafés" },
  headline: {
    sv: "Matsalen möter köket",
    en: "Front of house meets back of house",
  },
  subheadline: {
    sv: "Lagerkoll i köket, beställningar till leverantörer och marginaler på ett ställe, så att inget faller mellan stolarna.",
    en: "Kitchen stock, supplier orders and margins in one place, so nothing slips through the cracks.",
  },
  painPoints: [
    {
      pain: { sv: "Råvaror tar slut mitt i servicen", en: "Ingredients run out mid-service" },
      detail: { sv: "Ingen vet vad som finns i kylen förrän kocken öppnar dörren.", en: "Nobody knows what's in the fridge until the chef opens the door." },
      solution: { sv: "Lagerkoll på råvaror med larm vid lågt saldo — och leverantörsbeställningar direkt ur systemet innan det blir kris.", en: "Stock control on ingredients with low-level alerts — and supplier orders straight from the system before it becomes a crisis." },
      moduleSlug: "inventory",
    },
    {
      pain: { sv: "Kassan och köket pratar inte med varandra", en: "The till and the kitchen do not talk" },
      detail: { sv: "Det som säljs vid disken syns inte i lagret, och kön växer medan någon räknar.", en: "What is sold at the counter does not show in stock, and the queue grows while someone counts." },
      solution: { sv: "En snabb kassa vid disken som räknar ner lagret vid varje köp. Bordsbokning och delade notor finns inte ännu.", en: "A fast till at the counter that counts stock down with every sale. Table booking and split bills are not there yet." },
      moduleSlug: "pos",
    },
    {
      pain: { sv: "Marginalen försvinner någonstans mellan inköp och nota", en: "Margin disappears somewhere between purchasing and the bill" },
      detail: { sv: "Råvarupriser rör sig varje vecka men menypriserna sätts en gång per år.", en: "Ingredient prices move every week but menu prices are set once a year." },
      solution: { sv: "Kassaflödet och marginalerna syns löpande i finansvyn, och AI-rådgivaren flaggar när en marginal börjar läcka.", en: "Cash flow and margins are visible continuously in the finance view, and the AI advisor flags when a margin starts to leak." },
      moduleSlug: "finance",
    },
  ],
  compliance: {
    sv: "Dina kunders e-post, telefonnummer och adresser krypteras i databasen, och du kan exportera din data när du vill.",
    en: "Your customers’ email, phone numbers and addresses are encrypted in the database, and you can export your data whenever you want.",
  },
};
