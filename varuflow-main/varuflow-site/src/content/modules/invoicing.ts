import type { Module } from "./types";

export const invoicing: Module = {
  slug: "invoicing",
  gate: "invoicing",
  name: { sv: "Fakturering enligt svenska regler", en: "Swedish-standard invoicing" },
  description: {
    sv: "Fakturor med svensk moms och OCR-nummer, klara att skicka på sekunder. E-fakturan får du som fil i Peppol-format.",
    en: "Invoices with Swedish VAT and OCR numbers, ready to send in seconds. The e-invoice comes as a file in Peppol format.",
  },
  valueProp: {
    sv: "Fakturera på sekunder, med rätt moms från början. Byggd för svenska regler — inte anpassad till dem i efterhand.",
    en: "Invoice in seconds, with the right VAT from the start. Built for Swedish rules — not retrofitted to them.",
  },
  capabilities: [
    {
      title: { sv: "Svensk moms och OCR", en: "Swedish VAT and OCR" },
      description: { sv: "Momssatser, OCR-nummer och förfallodagar hanteras automatiskt på varje faktura.", en: "VAT rates, OCR numbers and due dates handled automatically on every invoice." },
    },
    {
      title: { sv: "E-faktura som Peppol-fil", en: "E-invoice as a Peppol file" },
      description: { sv: "Varuflow skapar en färdig fil i Peppol-format. Den skickar du genom din e-fakturaleverantör.", en: "Varuflow makes a finished file in Peppol format. You send it through your e-invoice provider." },
    },
    {
      title: { sv: "Påminnelser och kreditfakturor", en: "Reminders and credit notes" },
      description: { sv: "Automatiska betalningspåminnelser och kreditfakturor när något behöver rättas.", en: "Automatic payment reminders, and credit notes when something needs correcting." },
    },
  ],
  related: ["finance", "inventory"],
};
