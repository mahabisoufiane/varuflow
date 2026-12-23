import type { Solution } from "./types";

export const wholesale: Solution = {
  slug: "wholesale",
  eyebrow: { sv: "Byggt för B2B-grossister", en: "Built for B2B wholesalers" },
  headline: {
    sv: "Dina B2B-kunder förtjänar en modern portal",
    en: "Your B2B customers deserve a modern portal",
  },
  subheadline: {
    sv: "Låt kunderna lägga ordrar, följa fakturor och se leveransstatus i en portal i ditt varumärke, medan du sköter lager, kreditvillkor och fakturor på ett ställe.",
    en: "Let customers place orders, track invoices, and see delivery status in a portal in your brand, while you manage inventory, credit terms and invoices in one place.",
  },
  painPoints: [
    {
      pain: { sv: "Ordrar kommer via telefon, mejl och sms", en: "Orders arrive by phone, email and text" },
      detail: { sv: "Varje order måste skrivas av för hand — och fel smyger sig in på vägen.", en: "Every order has to be retyped by hand — and errors sneak in along the way." },
      solution: { sv: "Kundportalen låter kunderna beställa själva, med deras egna avtalspriser. Ordern landar direkt i lagret och faktureringen.", en: "The customer portal lets customers order themselves, at their own agreed prices. The order lands straight in inventory and invoicing." },
      moduleSlug: "inventory",
    },
    {
      pain: { sv: "Fakturering och betalningsbevakning tar dagar varje månad", en: "Invoicing and payment chasing eat days every month" },
      detail: { sv: "Manuell fakturering mot leveranser, och ingen hinner jaga förfallna betalningar.", en: "Manual invoicing against deliveries, and nobody has time to chase overdue payments." },
      solution: { sv: "Fakturor skapas ur ordrarna med rätt moms och OCR, e-fakturan får du som Peppol-fil, och påminnelser går ut automatiskt.", en: "Invoices are created from the orders with correct VAT and OCR, the e-invoice comes as a Peppol file, and reminders go out automatically." },
      moduleSlug: "invoicing",
    },
    {
      pain: { sv: "Ingen vet vad som finns i lager förrän det är slut", en: "Nobody knows what's in stock until it runs out" },
      detail: { sv: "Sälj lovar bort varor som inte finns, och inköp beställer på känsla.", en: "Sales promises goods that aren't there, and purchasing orders on gut feeling." },
      solution: { sv: "Lagret uppdateras i realtid vid varje order, och efterfrågeprognoserna säger vad du ska beställa innan bristen uppstår.", en: "Stock updates in real time with every order, and demand forecasts tell you what to order before the shortage happens." },
      moduleSlug: "analytics",
    },
  ],
  compliance: {
    sv: "Dina kunders e-post, telefonnummer och adresser krypteras i databasen, och du kan exportera din data när du vill.",
    en: "Your customers’ email, phone numbers and addresses are encrypted in the database, and you can export your data whenever you want.",
  },
};
