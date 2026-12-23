/* Privacy policy, terms and cookies. Written from what the product and this site do in code, December 2026.
   Change the text when the product changes, and LEGAL_DATE with it. */
import type { LocalizedText as T } from "./modules/types";

export interface LegalSection { title: T; body?: T[]; list?: T[]; table?: [T, T][]; after?: T[]; ask?: boolean }
export type LegalPage = "privacy" | "terms" | "cookies";
const t = (sv: string, en: string): T => ({ sv, en });

export const LEGAL: Record<LegalPage, { lead: T; sections: LegalSection[] }> = {
  privacy: {
    lead: t("Vilka personuppgifter vi har, varför vi har dem och vad du kan kräva av oss.", "What personal data we have, why we have it and what you can ask of us."),
    sections: [
      { title: t("Två olika roller", "Two different roles"), body: [
        t("För ditt konto, din betalning och när du skriver till oss bestämmer Varuflow hur uppgifterna används. Då är vi personuppgiftsansvariga.", "For your account, your payment and when you write to us, Varuflow decides how the data is used. We are then the controller."),
        t("Uppgifter om dina kunder, leverantörer och anställda som du lägger in i Varuflow är dina. Vi behandlar dem bara för din räkning, som personuppgiftsbiträde, enligt ett biträdesavtal med dig.", "Data about your customers, suppliers and staff that you put into Varuflow is yours. We only handle it on your behalf, as a processor, under a data processing agreement with you."),
      ] },
      { title: t("Uppgifter vi har", "Data we have"), list: [
        t("Konto: namn, e-post, roll och vilket företag du hör till.", "Account: name, email, role and which company you belong to."),
        t("Företag: namn, organisationsnummer, momsnummer, adress och valt abonnemang.", "Company: name, registration number, VAT number, address and chosen plan."),
        t("Betalning: vad du har betalat och när. Kortnumret lämnar du till Stripe, det kommer aldrig till oss.", "Payment: what you paid and when. You give the card number to Stripe; it never reaches us."),
        t("Demoförfrågan: namn, företag, e-post, storlek och det du skriver i formuläret.", "Demo request: name, company, email, size and what you write in the form."),
        t("Teknik: IP-adress, tidpunkter och felrapporter, för att tjänsten ska vara säker och fungera.", "Technical: IP address, times and error reports, to keep the service safe and working."),
        t("Det du själv lägger in: kunder, artiklar, order, fakturor och lager.", "What you put in yourself: customers, products, orders, invoices and stock."),
      ] },
      { title: t("Varför vi får använda dem", "Why we may use it"), table: [
        [t("Avtal", "Contract"), t("För att ge dig kontot och tjänsten och ta betalt.", "To give you the account and the service, and to charge for it.")],
        [t("Berättigat intresse", "Legitimate interest"), t("För att skydda tjänsten mot intrång, rätta fel och svara på din förfrågan.", "To protect the service against intrusion, fix faults and answer your request.")],
        [t("Lag", "Law"), t("För att spara vår egen bokföring så länge bokföringslagen kräver.", "To keep our own accounts for as long as the Swedish Bookkeeping Act requires.")],
      ], after: [t("Vi säljer inte personuppgifter och använder dem inte för annonser.", "We do not sell personal data or use it for advertising.")] },
      { title: t("Leverantörer som hjälper oss", "Suppliers that help us"), body: [t("De får bara det de behöver för sin uppgift.", "They only get what they need for their task.")], table: [
        [t("Supabase", "Supabase"), t("Inloggning och fillagring, i Stockholm.", "Login and file storage, in Stockholm.")],
        [t("Railway", "Railway"), t("Servern och databasen bakom appen.", "The server and database behind the app.")],
        [t("Vercel", "Vercel"), t("Visar webbplatsen och appen.", "Delivers the website and the app.")],
        [t("Stripe", "Stripe"), t("Kortbetalningar.", "Card payments.")],
        [t("Resend", "Resend"), t("Skickar e-post, till exempel fakturor och påminnelser.", "Sends email, such as invoices and reminders.")],
        [t("Sentry", "Sentry"), t("Felrapporter. Lösenord, e-post och IP-adresser tas bort innan de skickas från servern.", "Error reports. Passwords, email and IP addresses are removed before they leave the server.")],
        [t("OpenAI", "OpenAI"), t("Bara när du använder AI-funktionerna: frågan och de uppgifter som behövs för svaret.", "Only when you use the AI functions: the question and the data needed for the answer.")],
        [t("PostHog, Crisp och 46elks", "PostHog, Crisp and 46elks"), t("Statistik, chatt och sms, bara där de är påslagna.", "Statistics, chat and text messages, only where they are switched on.")],
        [t("Fortnox och andra du kopplar", "Fortnox and others you connect"), t("Får det du själv väljer att skicka dit.", "Get what you choose to send there.")],
      ], after: [t("Om en leverantör behandlar uppgifter utanför EU och EES ska det finnas ett giltigt skydd, som EU-kommissionens standardavtalsklausuler.", "If a supplier handles data outside the EU and EEA, there must be a valid safeguard, such as the European Commission’s standard contractual clauses.")] },
      { title: t("Hur länge vi sparar dem", "How long we keep it"), list: [
        t("Kontot: så länge du är kund. Ägaren kan radera företaget i appen, under inställningarna.", "The account: as long as you are a customer. The owner can delete the company in the app, under settings."),
        t("Fakturor och annan bokföring: sju år efter det kalenderår då räkenskapsåret tog slut, enligt bokföringslagen.", "Invoices and other accounts: seven years after the calendar year in which the financial year ended, under the Swedish Bookkeeping Act."),
        t("Demoförfrågningar: tills vi har svarat och ni har bestämt er.", "Demo requests: until we have answered and you have decided."),
        t("Tekniska loggar: bara så länge de behövs för säkerhet och felsökning.", "Technical logs: only as long as needed for safety and fault-finding."),
      ] },
      { title: t("Så skyddar vi dem", "How we protect it"), list: [
        t("All trafik går över krypterad förbindelse.", "All traffic goes over an encrypted connection."),
        t("Dina kunders e-post, telefonnummer och adresser krypteras i databasen.", "Your customers’ email, phone numbers and addresses are encrypted in the database."),
        t("Varje företags uppgifter hålls åtskilda, och du bestämmer vad varje medarbetare får se.", "Each company’s data is kept apart, and you decide what each member of staff may see."),
      ] },
      { title: t("Dina rättigheter", "Your rights"), body: [t("Du kan be att få", "You can ask to")], list: [
        t("se vilka uppgifter vi har om dig och få en kopia", "see what data we have about you and get a copy"),
        t("rätta det som är fel", "have mistakes corrected"),
        t("radera uppgifter som inte måste sparas enligt lag", "have data deleted that the law does not require us to keep"),
        t("begränsa eller invända mot hur vi använder dem", "limit or object to how we use it"),
        t("flytta dem till en annan tjänst", "move it to another service"),
      ], after: [
        t("Vi svarar inom en månad. Är du kund hos ett företag som använder Varuflow vänder du dig till det företaget.", "We answer within a month. If you are a customer of a company that uses Varuflow, contact that company."),
        t("Är du inte nöjd kan du klaga hos Integritetsskyddsmyndigheten, imy.se, eller myndigheten i ditt eget EU-land.", "If you are not satisfied, you can complain to the Swedish Authority for Privacy Protection, imy.se, or the authority in your own EU country."),
      ], ask: true },
    ],
  },
  terms: {
    lead: t("Vad du får, vad det kostar och vad som gäller om något går fel.", "What you get, what it costs and what applies if something goes wrong."),
    sections: [
      { title: t("Vem avtalet gäller", "Who this is for"), body: [t("Varuflow säljs till företag, inte till privatpersoner. Den som skapar kontot ska ha rätt att göra det för företaget.", "Varuflow is sold to businesses, not to private persons. Whoever creates the account must have the right to do so for the company.")] },
      { title: t("Tjänsten", "The service"), body: [t("Varuflow är ett program för lager, order, fakturor och kassa. Vad som ingår och vilka gränser som finns står på prissidan. Vi utvecklar tjänsten hela tiden. Tar vi bort något viktigt säger vi till minst 30 dagar innan.", "Varuflow is software for stock, orders, invoices and point of sale. The pricing page says what is included and which limits apply. We develop the service all the time. If we remove something important, we tell you at least 30 days before.")] },
      { title: t("Provperiod", "Trial"), body: [t("Du kan prova alla moduler i 14 dagar utan betalkort. Provperioden slutar av sig själv om du inte väljer ett abonnemang.", "You can try every module for 14 days without a payment card. The trial ends by itself unless you choose a plan.")] },
      { title: t("Pris och betalning", "Price and payment"), list: [
        t("Priserna står på prissidan, i kronor eller euro och utan moms.", "Prices are on the pricing page, in kronor or euro and without VAT."),
        t("Du betalar i förskott med kort, per månad eller per år.", "You pay in advance by card, per month or per year."),
        t("Abonnemanget förnyas tills du säger upp det.", "The plan renews until you cancel it."),
        t("Höjer vi priset säger vi till minst 30 dagar innan, och du kan säga upp innan det nya priset gäller.", "If we raise the price, we tell you at least 30 days before, and you can cancel before the new price applies."),
      ] },
      { title: t("Säga upp", "Cancelling"), body: [t("Du kan säga upp när du vill i appen. Du har kvar tjänsten till slutet av den period du har betalat för. Betald tid betalas inte tillbaka, om vi inte har brutit mot avtalet. Exportera din data innan kontot stängs.", "You can cancel whenever you want in the app. You keep the service until the end of the period you have paid for. Paid time is not refunded unless we have broken the agreement. Export your data before the account is closed.")] },
      { title: t("Din data", "Your data"), body: [t("Det du lägger in är ditt. Vi använder det bara för att driva tjänsten åt dig. Hur personuppgifter behandlas står i integritetspolicyn.", "What you put in is yours. We only use it to run the service for you. The privacy policy explains how personal data is handled.")] },
      { title: t("Ditt ansvar", "Your responsibility"), list: [
        t("Att uppgifterna du lägger in stämmer.", "That the details you put in are right."),
        t("Att fakturor, moms och bokföring följer lagen. Varuflow hjälper till men ersätter inte din redovisare.", "That invoices, VAT and accounts follow the law. Varuflow helps but does not replace your accountant."),
        t("Att hålla lösenord hemliga och säga till oss direkt om någon annan har kommit in på kontot.", "To keep passwords secret and tell us at once if someone else has got into the account."),
        t("Att inte använda tjänsten för skräppost, bedrägeri eller intrång.", "Not to use the service for spam, fraud or intrusion."),
      ] },
      { title: t("Avbrott och fel", "Outages and faults"), body: [t("Vi rättar fel så snart vi kan, men lovar inte att tjänsten alltid är fri från fel eller avbrott. Planerade avbrott säger vi till om i förväg.", "We fix faults as soon as we can, but do not promise that the service is always free of faults or outages. We tell you about planned outages in advance.")] },
      { title: t("Ansvar för skada", "Liability"), body: [t("Vi ansvarar för direkt skada som vi har orsakat genom att vara vårdslösa, högst det belopp du har betalat de senaste tolv månaderna. Vi ansvarar inte för utebliven vinst eller annan indirekt skada. Gränserna gäller inte vid uppsåt eller grov vårdslöshet, eller där lagen säger något annat.", "We are liable for direct damage that we caused by being negligent, up to the amount you paid in the last twelve months. We are not liable for lost profit or other indirect damage. These limits do not apply to intent or gross negligence, or where the law says otherwise.")] },
      { title: t("Stänga av ett konto", "Closing an account"), body: [t("Vi kan stänga av ett konto som inte betalas eller som används i strid med avtalet. Vi säger till först och ger dig tid att rätta till det, om det inte är bråttom för säkerheten.", "We may close an account that is not paid for or that is used in breach of this agreement. We tell you first and give you time to put it right, unless security makes it urgent.")] },
      { title: t("Ändringar och tvist", "Changes and disputes"), body: [t("Ändrar vi villkoren säger vi till minst 30 dagar innan. Svensk lag gäller. En tvist som vi inte kan lösa tillsammans avgörs av svensk allmän domstol.", "If we change these terms, we tell you at least 30 days before. Swedish law applies. A dispute that we cannot settle together is decided by the Swedish general courts.")], ask: true },
    ],
  },
  cookies: {
    lead: t("Den här webbplatsen spårar dig inte. Därför finns det heller ingen ruta att klicka bort.", "This website does not track you. That is why there is no box to click away either."),
    sections: [
      { title: t("På webbplatsen", "On this website"), table: [[t("NEXT_LOCALE", "NEXT_LOCALE"), t("Kommer ihåg om du valde svenska eller engelska. Försvinner när du stänger webbläsaren.", "Remembers whether you chose Swedish or English. Gone when you close the browser.")]],
        after: [t("Vi har ingen besöksstatistik, inga annonser och inga kakor från andra företag här.", "We have no visitor statistics, no adverts and no cookies from other companies here.")] },
      { title: t("I appen, när du är inloggad", "In the app, when you are logged in"), table: [
        [t("Inloggning", "Login"), t("Håller dig inloggad. Utan den fungerar inte appen.", "Keeps you logged in. The app does not work without it.")],
        [t("Dina val", "Your choices"), t("Språk, utseende och liknande sparas i din egen webbläsare.", "Language, appearance and the like are saved in your own browser.")],
      ] },
      { title: t("Så tar du bort dem", "How to remove them"), body: [t("Radera webbplatsdata i webbläsarens inställningar. Du blir då utloggad ur appen.", "Clear site data in your browser’s settings. You are then logged out of the app.")], ask: true },
    ],
  },
};
