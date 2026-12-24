// File: frontend/scripts/test_app_i18n.mjs
// Purpose: the most used pages of the logged-in app speak the user's language,
// and the dashboard's totals cover every invoice and every low-stock row.
// Run with: `npm run test:app-i18n` (from frontend/). No dependencies.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const read = (p) => readFileSync(resolve(root, p), "utf8");

const APP = "src/app/[locale]/(app)";
const FILES = [
  "src/components/console/ConsoleHeader.tsx",
  "src/components/console/ConsoleShell.tsx",
  "src/components/console/ContentPanel.tsx",
  "src/components/console/ResourceTree.tsx",
  "src/components/console/TaskDrawer.tsx",
  "src/components/app/AiActionCards.tsx",
  "src/components/app/CommandPalette.tsx",
  "src/components/app/PwaInstallBanner.tsx",
  "src/components/app/RoleContext.tsx",
  "src/components/app/SessionTimeoutModal.tsx",
  "src/components/app/WorkspaceSwitcher.tsx",
  "src/components/app/OnboardingChecklist.tsx",
  "src/components/barcode/BarcodeInput.tsx",
  "src/components/dashboard/RecentActivity.tsx",
  "src/components/inventory/AutoReorderBadge.tsx",
  "src/components/MobileBottomNav.tsx",
  "src/components/ui/ThemeToggle.tsx",
  "src/components/ui/dialog.tsx",
  "src/components/ui/sheet.tsx",
  `${APP}/dashboard/page.tsx`,
  `${APP}/invoices/page.tsx`,
  `${APP}/invoices/new/page.tsx`,
  `${APP}/customers/page.tsx`,
  `${APP}/customers/new/page.tsx`,
  `${APP}/customers/[id]/page.tsx`,
  `${APP}/inventory/page.tsx`,
  `${APP}/inventory/products/page.tsx`,
  `${APP}/inventory/products/new/page.tsx`,
  `${APP}/inventory/products/[id]/page.tsx`,
  `${APP}/inventory/purchase-orders/page.tsx`,
  `${APP}/inventory/purchase-orders/new/page.tsx`,
  `${APP}/quotes/page.tsx`,
  `${APP}/quotes/new/page.tsx`,
  `${APP}/quotes/[id]/page.tsx`,
  `${APP}/reports/pnl/page.tsx`,
  `${APP}/accounting/vat/page.tsx`,
];
const LOCALES = ["en", "sv", "no", "da"];
const MESSAGES = Object.fromEntries(LOCALES.map((l) => [l, JSON.parse(read(`messages/${l}.json`))]));
const lookup = (locale, key) => key.split(".").reduce((node, part) => node?.[part], MESSAGES[locale]);

const withoutComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");

/** Splits a component file at each top-level function, since two components of
 *  one file may use the same variable name for two namespaces. */
function keysUsed(src) {
  const literal = new Set();
  const prefixes = new Set();
  for (const part of src.split(/^(?=(?:export default |export )?function )/m)) {
    for (const [, name, namespace = ""] of part.matchAll(/const (\w+)\s*=\s*useTranslations\((?:"([^"]+)")?\)/g)) {
      const full = (key) => (namespace ? `${namespace}.${key}` : key);
      const call = `(?<![\\w.])${name}(?:\\.rich)?\\(\\s*`;
      for (const [, key] of part.matchAll(new RegExp(`${call}"([^"]+)"`, "g"))) literal.add(full(key));
      for (const [, key] of part.matchAll(new RegExp(`${call}\`([^\`$]+)\\$\\{`, "g"))) prefixes.add(full(key));
    }
  }
  // Keys kept in a constant and passed to t() later.
  for (const [, key] of src.matchAll(/"((?:app|nav|audit|dashboard)\.[\w.]+)"/g)) {
    if (!lookup("en", key) || typeof lookup("en", key) === "string") literal.add(key);
  }
  return { literal, prefixes };
}

test("every key used on the translated pages exists in en, sv, no and da", () => {
  let checked = 0;
  for (const file of FILES) {
    const { literal, prefixes } = keysUsed(withoutComments(read(file)));
    for (const key of literal) {
      // A namespace passed to useTranslations is not a message.
      if (typeof lookup("en", key) === "object") continue;
      for (const locale of LOCALES) {
        assert.equal(typeof lookup(locale, key), "string", `${file}: ${key} missing in ${locale}.json`);
      }
      checked++;
    }
    for (const prefix of prefixes) {
      // `app.vat.box.${country}_…` → every key under app.vat.box
      const parent = prefix.slice(0, prefix.lastIndexOf("."));
      const wanted = Object.keys(lookup("en", parent) ?? {});
      assert.ok(wanted.length > 0, `${file}: nothing under ${parent}`);
      for (const locale of LOCALES) {
        for (const key of wanted) {
          assert.equal(typeof lookup(locale, `${parent}.${key}`), "string", `${parent}.${key} missing in ${locale}.json`);
        }
      }
    }
  }
  assert.ok(checked > 400, `only ${checked} keys found: the scanner no longer matches the code`);
});

test("translations keep the placeholders, tags and plural forms of the English text", () => {
  const names = (msg) => [...new Set([...msg.matchAll(/\{(\w+)(?=[,}])/g)].map((m) => m[1]))].sort();
  const tags = (msg) => [...msg.matchAll(/<\/?\w+>/g)].map((m) => m[0]).sort();
  const walk = (node, path) => {
    for (const [key, value] of Object.entries(node)) {
      const full = `${path}.${key}`;
      if (typeof value === "object") { walk(value, full); continue; }
      for (const locale of LOCALES) {
        const msg = lookup(locale, full);
        assert.deepEqual(names(msg), names(value), `${locale} ${full}: placeholders`);
        assert.deepEqual(tags(msg), tags(value), `${locale} ${full}: tags`);
        let depth = 0;
        for (const ch of msg) { if (ch === "{") depth++; if (ch === "}") depth--; assert.ok(depth >= 0, `${locale} ${full}`); }
        assert.equal(depth, 0, `${locale} ${full}: braces`);
        if (msg.includes(", plural,")) assert.match(msg, /other \{/, `${locale} ${full}: plural without "other"`);
      }
    }
  };
  walk(MESSAGES.en.app, "app");
});

test("the translated pages have no hard-coded text or locale", () => {
  // Names and codes that are the same in every language.
  const same = new Set(["PDF", "CSV", "XML", "SEK", "NOK", "DKK", "EUR", "USD", "Excel", "ESC", "V", "AI"]);
  for (const file of FILES) {
    const src = withoutComments(read(file));
    for (const [, text] of src.matchAll(/(?<!=)>\s*([A-Z][A-Za-z][^<>{}=;()]*?)\s*</g)) {
      assert.ok(same.has(text.trim()), `${file}: hard-coded text "${text.trim()}"`);
    }
    for (const [, attr, text] of src.matchAll(/\b(placeholder|title|aria-label|label|sub)="([^"]*[A-Za-z]{3}[^"]*)"/g)) {
      // A sample code such as "HAV-001" is not language.
      if (!/^[A-Z]+-\d+$/.test(text)) assert.fail(`${file}: hard-coded ${attr} "${text}"`);
    }
    for (const [, text] of src.matchAll(/toast(?:\.\w+)?\(\s*["`]([^"`]+)/g)) {
      assert.fail(`${file}: hard-coded toast "${text}"`);
    }
    assert.doesNotMatch(src, /"(sv-SE|en-GB|en-US|nb-NO|da-DK)"/, `${file}: fixed locale`);
    assert.doesNotMatch(src, /toLocale\w*\(\)/, `${file}: browser locale instead of the app's`);
  }
});

/** Node 22.18+ reads .ts itself; older versions go through the typescript package. */
async function loadTs(path) {
  const file = resolve(root, path);
  try {
    return await import(pathToFileURL(file).href);
  } catch (e) {
    if (e.code !== "ERR_UNKNOWN_FILE_EXTENSION" && !(e instanceof SyntaxError)) throw e;
    const ts = (await import("typescript")).default;
    const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
  }
}

const invoice = (id, days_overdue, total_sek) => ({
  customer: "Kund AB", invoice_number: id, invoice_id: id, total_sek, due_date: "2026-01-05", days_overdue,
});

test("Outstanding counts every unpaid invoice, the overdue ones too", async () => {
  const { summariseReceivables } = await loadTs("src/lib/dashboard-totals.ts");
  const current = Array.from({ length: 150 }, (_, i) => invoice(`C${i}`, 0, "10.00"));
  const result = summariseReceivables({
    current,
    days_1_30: [invoice("A1", 5, "100.00")],
    days_31_60: [],
    days_61_90: [],
    days_90_plus: [invoice("A2", 120, "200.00")],
    total_outstanding: "1800.00",
  });
  assert.equal(result.total, 1800);
  assert.equal(result.count, 152);
  assert.equal(result.overdueCount, 2);
  assert.deepEqual(result.first.map((i) => i.invoice_number), ["A2", "A1", "C0", "C1", "C2", "C3"]);
});

test("Low stock is read to the last page, and a failed page is an error, not a short count", async () => {
  const { fetchAllPages } = await loadTs("src/lib/dashboard-totals.ts");
  const rows = Array.from({ length: 25 }, (_, i) => i);
  const page = async (limit, offset) => rows.slice(offset, offset + limit);
  assert.deepEqual(await fetchAllPages(page, 10), rows);
  assert.deepEqual(await fetchAllPages(page, 25), rows);
  await assert.rejects(fetchAllPages(async (limit, offset) => {
    if (offset > 0) throw new Error("503");
    return page(limit, offset);
  }, 10));
  await assert.rejects(fetchAllPages(async (limit) => rows.slice(0, limit), 10, 3));
});

test("the dashboard uses the full totals and shows an error when a request fails", () => {
  const dash = read(`${APP}/dashboard/page.tsx`);
  assert.match(dash, /\/api\/invoicing\/aging/);
  assert.match(dash, /low_stock_only=true&limit=\$\{limit\}&offset=\$\{offset\}/);
  assert.doesNotMatch(dash, /invoices\?status=SENT"\)/);
  for (const source of ["invoices", "stock", "overview"]) {
    assert.match(dash, new RegExp(`value=\\{errs\\.${source} \\? "—"`));
  }
  assert.match(read("src/components/dashboard/RecentActivity.tsx"), /failed \? \(/);
});

test("dates and numbers follow the app's language", async () => {
  const f = await loadTs("src/lib/intl-format.ts");
  assert.deepEqual(["sv", "en", "no", "da", "ar"].map(f.intlLocale), ["sv-SE", "en-GB", "nb-NO", "da-DK", "ar"]);
  assert.equal(f.formatDay("2026-01-05", "sv-SE"), "2026-01-05");
  assert.equal(f.formatDay("2026-01-05", "en-GB"), "05/01/2026");
  assert.equal(f.formatDay("not a date", "sv-SE"), "not a date");
  assert.equal(f.formatPercent(12.34, "en-GB", 1), "12.3%");
  assert.match(f.formatPercent(12.34, "sv-SE", 1), /^12,3\s%$/);
  assert.equal(f.formatPeriod("2026-01-01", "2026-01-31", "sv-SE"), "januari 2026");
  assert.equal(f.formatPeriod("2026-01-01", "2026-03-31", "en-GB"), "1 Jan 2026 – 31 Mar 2026");
  assert.deepEqual(f.timeAgoParts("2026-01-05T10:00:00Z", Date.parse("2026-01-05T13:30:00Z")), {
    key: "app.common.timeHours", n: 3,
  });
});
