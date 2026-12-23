import { NextResponse } from "next/server";
import { leadSchema } from "@/lib/lead";

// Demo requests are forwarded into the Varuflow app's public waitlist
// endpoint so they land in the product database 
// with zero external services. If it cannot be passed on, the lead is logged
// and the visitor is told, so nobody waits for an answer that will not come.
const APP_API = process.env.APP_API_URL ?? "https://varuflow-production.up.railway.app";

export async function POST(request: Request) {
  // Only JSON: another website cannot send that from a visitor's browser without this server agreeing first.
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json({ ok: false, error: "content_type" }, { status: 415 });
  }
  const text = await request.text();
  if (text.length > 10_000) return NextResponse.json({ ok: false, error: "too_large" }, { status: 413 });

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }

  const parsed = leadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "validation", issues: parsed.error.issues },
      { status: 422 },
    );
  }

  const lead = parsed.data;
  // Names and addresses are written to the log only when it is the one place the request still exists.
  const keep = () => console.error("[lead] not stored in full:", { ...lead, receivedAt: new Date().toISOString() });

  try {
    const details = `${lead.company} — ${lead.name} (demo, ${lead.size})${lead.message ? `: ${lead.message}` : ""}`;
    const company_name = details.slice(0, 255);
    const res = await fetch(`${APP_API}/api/waitlist`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: lead.email, company_name }),
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      // The product stores 255 characters. Anything longer stays in the log, so no message is lost.
      if (details.length > 255) keep();
      return NextResponse.json({ ok: true });
    }
    // 409: this address is already on the list. The new details are not saved there, so keep them in the log.
    if (res.status === 409) {
      keep();
      return NextResponse.json({ ok: true });
    }
    console.error("[lead] forward failed:", res.status);
  } catch (e) {
    console.error("[lead] forward unreachable:", e);
  }
  keep();

  return NextResponse.json({ ok: false, error: "forward_failed" }, { status: 502 });
}
