// File: frontend/scripts/test_dead_calls.mjs
// Purpose: pages must call endpoints the API really has, say so when a
// function does not exist, and never show a failed request as "all is well".
// Run with: `npm run test:dead-calls` (from frontend/)
//
// Zero-dep node --test, reading source like the other scripts here.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(resolve(root, "src", p), "utf8");
const page = (p) => read(`app/[locale]/(app)/${p}/page.tsx`);

const NOT_AVAILABLE = [
  "invoices/peppol", "marketing/surveys", "bookings/reminders", "mobile/widgets", "mobile/watch",
  "mobile/shortcuts", "integrations/api-docs", "integrations/webhooks", "integrations/zapier",
];
const REDIRECTS = {
  "integrations/api-keys": "/settings/developer",
  "inventory/auto-reorder": "/settings/auto-reorder",
  "inventory/forecasting": "/analytics/forecasting",
  "hr/payroll": "/accounting/payroll",
};
// page → [must call, must not call]
const CALLS = {
  "investor/cap-table": ["/api/cap-table/share-classes", "/api/cap-table/classes"],
  "ai/contracts": ["/api/integrations/api/ai/contracts/draft", '"/api/ai/contracts/draft"'],
  "projects": ["/api/invoicing/customers", "/api/inventory/customers"],
  "projects/retainers": ["/api/invoicing/customers", "/api/inventory/customers"],
  "projects/time": ["/api/invoicing/customers", "/api/inventory/customers"],
  "hr": ["/api/bookings/staff", "/api/team/members"],
  "invoices/installments": ["/api/invoicing/installments", "/api/invoices/"],
  "invoices/credit-notes": ["/api/credit-notes", "/api/invoices/"],
  "invoices/dunning": ["/api/invoicing/aging", "/api/invoices/"],
  "settings/commissions": ["/api/bookings/staff", '"/api/staff"'],
  "settings/timezones": ["/api/location-timezones", "/api/org/locations"],
  "settings/notification-bundles": ["api.patch<NotificationBundle>", "api.put"],
  "bookings/checkin": ["/api/bookings/appointments", "/api/bookings/today"],
  "bookings/walkins": ["/api/bookings/walk-in", "/api/bookings/waitlist"],
  "b2b/org-members": ["/api/customer-org/approvals/", "/deactivate"],
  "mobile/alerts": ["/api/lock-screen-alerts/?", '"/api/lock-screen-alerts"'],
  "mobile/invoices": ["/api/inventory/products", "/api/inventory/items"],
  "mobile/routes": ['"/api/uploads"', "upload-pod-photo"],
  "mobile/terminal": ["/api/mobile/terminal/sessions", "/api/invoicing/refund"],
  "customer-app/timelines": ["/api/timelines/events/", "}/events/${"],
  "customer-app/membership-tiers": ["api.patch(`/api/membership-tiers/", "api.put(`/api/membership-tiers/${id}"],
  "trust-safety/disputes": ["detail.messages", "/messages`).catch"],
};

for (const p of NOT_AVAILABLE) {
  test(`${p} says it is not available and calls nothing`, () => {
    const src = page(p);
    assert.match(src, /<NotAvailable titleKey="title_\w+" \/>/);
    assert.doesNotMatch(src, /\/api\/|toast|<button/);
  });
}

test("menus do not link to functions that do not exist", () => {
  assert.doesNotMatch(page("marketing"), /marketing\/surveys/);
  assert.doesNotMatch(page("integrations"), /integrations\/zapier/);
  const tree = read("components/console/resource-tree.config.ts");
  for (const p of NOT_AVAILABLE) assert.ok(!tree.includes(`/${p}"`), p);
});

for (const [from, to] of Object.entries(REDIRECTS)) {
  test(`${from} opens the page that works`, () => {
    assert.ok(page(from).includes(`href: "${to}"`));
    assert.ok(existsSync(resolve(root, `src/app/[locale]/(app)${to}/page.tsx`)));
  });
}

for (const [p, [wanted, dead]] of Object.entries(CALLS)) {
  test(`${p} uses the endpoint the API has`, () => {
    assert.ok(page(p).includes(wanted), `missing ${wanted}`);
    assert.ok(!page(p).includes(dead), `still has ${dead}`);
  });
}

test("quick actions send the fields the API accepts", () => {
  const src = read("components/QuickActionSheet.tsx");
  assert.match(src, /"\/api\/inventory\/movements"[\s\S]{0,120}warehouse_id[\s\S]{0,60}type: direction/);
  assert.match(src, /\/payments`, \{\s+amount,\s+payment_date/);
  assert.doesNotMatch(src, /stock-movements|\/pay`|line_items|status=unpaid/);
});

test("the trial sequence page shows the state without a switch the API lacks", () => {
  assert.doesNotMatch(page("admin/sequences"), /EnabledToggle|method: "PATCH"/);
});

test("the portal profile is saved with PATCH and reports a failure", () => {
  const src = read("app/portal/profile/page.tsx");
  assert.match(src, /portalApi\.patch\("\/api\/portal\/profile"/);
  assert.match(src, /role="alert"/);
});

test("the contact form thanks people only after the server accepted", () => {
  const src = read("app/[locale]/(marketing)/contact/ContactForm.tsx");
  assert.match(src, /\/api\/waitlist`/);
  assert.match(src, /if \(!res\.ok\) throw[\s\S]*setDone\(true\)/);
  // The endpoint stores no message, so the form must not ask for one.
  assert.doesNotMatch(src, /<textarea|\/signup/);
});

for (const p of [
  "invoices/dunning", "invoices/installments", "invoices/credit-notes", "settings/commissions",
  "settings/timezones", "settings/notification-bundles", "bookings/checkin", "bookings/walkins",
  "mobile/alerts", "mobile/terminal", "investor/cap-table", "hr", "hr/training", "ai", "ai/automation",
  "anomaly-detection", "reconciliation", "accounting/bank-reconciliation", "compliance/risk",
  "analytics/forecasting", "trust-safety/disputes",
]) {
  test(`${p} shows an error when loading fails`, () => {
    assert.match(page(p), /<LoadError/);
  });
}

test("a failed anomaly list does not say that nothing was found", () => {
  assert.match(page("reporting/anomalies"), /!error && items\.length === 0/);
});

test("a skipped reminder is not reported as sent", () => {
  assert.match(page("invoices/dunning"), /r\.status === "sent"\) toast\.success/);
});
