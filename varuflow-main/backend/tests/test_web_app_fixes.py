"""Rules behind the December 2026 fixes: trial, plans, billing, balances, VAT boxes, invoice PDF."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from decimal import Decimal as D
from types import SimpleNamespace as NS

import pytest

from app.features.auth.organization import OrgPlan
from app.services.plan_access import effective_plan, limit_key

NOW = datetime(2026, 12, 23, 12, tzinfo=timezone.utc)


def org(plan=OrgPlan.FREE, **kw):
    base = dict(plan=plan, plan_tier=None, trial_started_at=None, trial_ends_at=None, trial_converted_at=None,
                stripe_subscription_id=None, trial_extended_count=0, trial_plan=None, trial_source=None)
    return NS(**{**base, **kw})


def in_trial(**kw):
    return org(trial_started_at=NOW - timedelta(days=3), trial_ends_at=NOW + timedelta(days=11), **kw)


# ── Trial and plans ───────────────────────────────────────────────────────────

def test_trial_opens_pro_and_ends_by_its_date():
    o = in_trial()
    assert effective_plan(o, NOW) == OrgPlan.PRO
    assert effective_plan(o, NOW + timedelta(days=12)) == OrgPlan.FREE
    assert o.plan == OrgPlan.FREE  # nothing is paid, and the database says so


def test_limits_follow_the_tier():
    assert limit_key(org(OrgPlan.PRO, plan_tier="starter"), NOW) == "STARTER"
    assert limit_key(org(OrgPlan.PRO), NOW) == "PRO"  # customers from before tiers lose nothing
    assert limit_key(org(OrgPlan.ENTERPRISE, plan_tier="starter"), NOW) == "ENTERPRISE"
    assert limit_key(in_trial(), NOW) == "PRO"


@pytest.mark.asyncio
async def test_expired_trial_never_downgrades_who_pays():
    from app.services.trial_service import expire_trial

    class Db:
        async def flush(self): ...

    paying = org(OrgPlan.PRO, trial_started_at=NOW, trial_ends_at=NOW)
    await expire_trial(paying, Db())
    assert paying.plan == OrgPlan.PRO and paying.trial_converted_at is not None


# ── Billing ───────────────────────────────────────────────────────────────────

def test_a_missing_price_is_refused_not_replaced(monkeypatch):
    from fastapi import HTTPException

    from app.features.billing import billing
    monkeypatch.setattr(billing.settings, "STRIPE_STARTER_PRICE_ID", "")
    monkeypatch.setattr(billing.settings, "STRIPE_PRO_PRICE_ID", "price_pro")
    assert billing._price_id_for_plan("professional") == "price_pro"
    with pytest.raises(HTTPException) as e:
        billing._price_id_for_plan("starter")
    assert e.value.status_code == 409  # 503 means maintenance in the web app


def test_paid_plan_never_lowers_enterprise():
    from app.features.billing.billing import _give_paid_plan
    big = org(OrgPlan.ENTERPRISE)
    assert _give_paid_plan(big, subscription_id="sub_1", tier="starter") is False
    assert big.plan == OrgPlan.ENTERPRISE and big.plan_tier is None
    small = in_trial()
    assert _give_paid_plan(small, subscription_id="sub_2", tier="starter") is True
    assert (small.plan, small.plan_tier, small.stripe_subscription_id) == (OrgPlan.PRO, "starter", "sub_2")
    assert small.trial_converted_at is not None


def _stripe(monkeypatch, subs: dict):
    """A stand-in for Stripe that holds *subs* and remembers every change."""
    from app.services import subscription_billing as sb
    calls = []
    monkeypatch.setattr(sb.settings, "STRIPE_SECRET_KEY", "sk")
    monkeypatch.setattr(sb, "_stripe", lambda: NS(Subscription=NS(
        retrieve=lambda i: subs[i],
        list=lambda **kw: {"data": [{"id": i, **s} for i, s in subs.items()]},
        modify=lambda i, **kw: calls.append((i, kw)),
    )))
    return sb, calls


@pytest.mark.asyncio
async def test_pause_and_resume_reach_stripe(monkeypatch):
    sb, calls = _stripe(monkeypatch, {"sub_1": {"status": "active", "current_period_start": int((NOW - timedelta(days=9)).timestamp())}})
    o = org(OrgPlan.PRO, stripe_subscription_id="sub_1", stripe_customer_id="cus_1", paused_at=NOW,
            pause_ends_at=NOW + timedelta(days=30))
    until = NOW + timedelta(days=30)
    await sb.pause_charging(o, until)
    await sb.resume_charging(o)
    assert calls == [
        ("sub_1", {"pause_collection": {"behavior": "void", "resumes_at": int(until.timestamp())}}),
        ("sub_1", {"pause_collection": ""}),
    ]


@pytest.mark.asyncio
async def test_a_pause_over_the_renewal_is_no_free_month(monkeypatch):
    item = {"current_period_start": int((NOW + timedelta(hours=5)).timestamp())}  # where newer Stripe versions keep it
    sb, calls = _stripe(monkeypatch, {"sub_1": {"status": "active", "items": {"data": [item]}}})
    paused = {"stripe_subscription_id": "sub_1", "stripe_customer_id": "cus_1", "paused_at": NOW}
    await sb.resume_charging(org(OrgPlan.PRO, **paused, pause_ends_at=NOW + timedelta(hours=9)))
    assert calls == [("sub_1", {"pause_collection": "", "billing_cycle_anchor": "now", "proration_behavior": "none",
                                "idempotency_key": f"resume-sub_1-{int(NOW.timestamp())}"})]
    # The pause ended before the renewal: Stripe has charged that period, so no second one starts.
    calls.clear()
    await sb.resume_charging(org(OrgPlan.PRO, **paused, pause_ends_at=NOW + timedelta(hours=2)))
    assert calls == [("sub_1", {"pause_collection": ""})]


@pytest.mark.asyncio
async def test_an_ended_subscription_is_replaced_by_the_live_one(monkeypatch):
    sb, _ = _stripe(monkeypatch, {"old": {"status": "canceled"}, "new": {"status": "past_due"}})
    o = org(OrgPlan.FREE, stripe_subscription_id="old", stripe_customer_id="cus_1")
    assert await sb.find_subscription_id(o) == "new" == o.stripe_subscription_id


@pytest.mark.asyncio
async def test_pause_fails_loudly_when_stripe_does(monkeypatch):
    sb, _ = _stripe(monkeypatch, {})  # it does not know the subscription
    with pytest.raises(sb.BillingUnavailable):
        await sb.pause_charging(org(OrgPlan.PRO, stripe_subscription_id="sub_1", stripe_customer_id=None), NOW)


def test_paying_an_invoice_is_not_buying_a_plan():
    from app.services.stripe_events import is_invoice_payment
    def event(mode, meta):
        return {"type": "checkout.session.completed", "data": {"object": {"mode": mode, "metadata": meta}}}
    assert is_invoice_payment(event("payment", {"invoice_id": "i", "org_id": "o"}))
    assert not is_invoice_payment(event("subscription", {"org_id": "o", "plan": "starter"}))


class _Db:
    """Just enough database for one invoice: the first question finds it, the second finds no earlier payment."""
    def __init__(self, invoice, earlier=None):
        self.answers, self.added = [invoice, earlier], []
    async def scalar(self, _):
        return self.answers.pop(0)
    def add(self, row):
        self.added.append(row)


@pytest.mark.asyncio
@pytest.mark.parametrize("due,paid,status", [("100", "PAID", 1), ("250", "SENT", 1), ("0", "PAID", 1)])
async def test_invoice_money_is_always_booked(monkeypatch, due, paid, status):
    import uuid

    from app.features.invoicing.models import InvoiceStatus
    from app.services import stripe_events as se

    async def left(_db, _inv):
        return D(due)
    monkeypatch.setattr(se, "invoice_due", left)
    monkeypatch.setattr(se, "Payment", type("P", (), {"id": None, "invoice_id": None, "reference": None, "__init__": lambda s, **k: s.__dict__.update(k)}))
    start = InvoiceStatus.PAID if due == "0" else InvoiceStatus.SENT
    inv = NS(id=uuid.uuid4(), org_id=uuid.uuid4(), currency="EUR", exchange_rate=D("1"), status=start, stripe_payment_link_status="pending")
    db = _Db(inv)
    await se.book_invoice_payment(db, {"id": "cs_1", "amount_total": 10000, "currency": "eur", "payment_status": "paid",
                                       "metadata": {"invoice_id": str(inv.id), "org_id": str(inv.org_id)}})
    assert inv.status.value == paid and len(db.added) == status
    assert db.added[0].amount == D("100") and db.added[0].currency == "EUR"


# ── What is owed ──────────────────────────────────────────────────────────────

def test_amount_due_counts_deposit_payments_and_credits():
    from app.services.invoice_balance import amount_due
    final = NS(invoice_type="final", deposit_amount=D("1000"), total_sek=D("5000"))
    assert amount_due(final, D("500"), D("250")) == D("3250")
    plain = NS(invoice_type="standard", deposit_amount=None, total_sek=D("5000"))
    assert amount_due(plain, D("0"), D("0")) == D("5000")
    deposit = NS(invoice_type="deposit", deposit_amount=D("1000"), total_sek=D("1000"))
    assert amount_due(deposit, D("0"), D("0")) == D("1000")


# ── VAT return ────────────────────────────────────────────────────────────────

def test_swedish_boxes():
    from app.features.analytics.vat_return import se_boxes
    boxes = se_boxes({D("25.00"): (D("1000"), D("250")), D("12.00"): (D("100"), D("12")), D("6.00"): (D("50"), D("3")),
                      D("0.00"): (D("77"), D("0"))}, D("40"))
    assert {b.label: b.amount for b in boxes} == {
        "Box 05": D("1150.00"), "Box 10": D("250.00"), "Box 11": D("12.00"), "Box 12": D("3.00"),
        "Box 48": D("40.00"), "Box 49": D("225.00"),
    }


# ── Invoice documents ─────────────────────────────────────────────────────────

def _invoice(**kw):
    customer = NS(company_name="Kund & Co <AB>", org_number="556677-8899", vat_number="SE556677889901", address="Gatan 1", email=None)
    line = NS(description="Vara", quantity=D("2.000"), unit_price=D("100"), tax_rate=D("25"), line_total=D("200"))
    return NS(**{**dict(invoice_number="INV-2026-0001", issue_date="2026-12-23", due_date="2027-01-22", status=NS(value="SENT"),
                        customer=customer, line_items=[line], subtotal=D("200"), vat_amount=D("50"), total_sek=D("250"),
                        currency="SEK", invoice_type="standard", deposit_amount=None, notes=None), **kw})


def _seller(**kw):
    return NS(**{**dict(name="Säljare AB", org_number="559012-3456", vat_number="SE559012345601", address="Vägen 2",
                        payment_details="Bankgiro 5050-1055", invoice_email=None, country_code=None), **kw})


def test_pdf_language():
    from app.features.invoicing.pdf import invoice_language
    assert invoice_language(_invoice(), _seller()) == "sv"
    assert invoice_language(_invoice(currency="EUR"), _seller()) == "en"
    foreign = _invoice()
    foreign.customer.vat_number = "DE123456789"
    assert invoice_language(foreign, _seller()) == "en"


def test_pdf_is_made():
    from app.features.invoicing._shared import _generate_invoice_pdf
    assert _generate_invoice_pdf(_invoice(), _seller()).startswith(b"%PDF")


def test_e_invoice_needs_a_real_vat_number():
    from fastapi import HTTPException

    from app.features.invoicing._shared import _generate_peppol_xml
    with pytest.raises(HTTPException) as e:
        _generate_peppol_xml(_invoice(), _seller(vat_number=None))
    assert e.value.detail["code"] == "SELLER_VAT_MISSING"
    xml = _generate_peppol_xml(_invoice(currency="EUR"), _seller()).decode()
    assert "SE559012345601" in xml and 'currencyID="SEK"' not in xml


# ── Callbacks that anyone can call ────────────────────────────────────────────

@pytest.mark.asyncio
@pytest.mark.parametrize("module", ["gcc_payments", "local_payments"])
async def test_unverified_payment_callbacks_are_refused(module):
    import importlib

    from fastapi import HTTPException
    m = importlib.import_module(f"app.features.storefront.{module}")
    with pytest.raises(HTTPException) as e:
        await m.payment_webhook("klarna", None, None)
    assert e.value.status_code == 501


def test_a_bank_debit_that_arrives_later_is_booked():
    from app.services.stripe_events import is_invoice_payment

    session = {"mode": "payment", "metadata": {"invoice_id": "i", "org_id": "o"}}
    for kind in ("checkout.session.completed", "checkout.session.async_payment_succeeded"):
        assert is_invoice_payment({"type": kind, "data": {"object": session}})
    assert not is_invoice_payment({"type": "checkout.session.async_payment_failed", "data": {"object": session}})


@pytest.mark.parametrize("source", ["invoices", "customers", "expenses", "products"])
def test_report_filters_get_the_right_type(source):
    from datetime import date

    from fastapi import HTTPException

    from app.features.analytics.bi import _ALLOWED_SOURCES, _build_report_sql

    src = _ALLOWED_SOURCES[source]
    config = {"group_by": [src["fields"][0]], "filters": [
        {"field": src["numeric_fields"][0], "op": ">", "value": "1 000,50"},
        {"field": src["date_fields"][0], "op": ">=", "value": "2026-01-31"},
    ]}
    _, params = _build_report_sql(source, config, "org")
    assert params["p0"] == D("1000.50") and params["p1"] == date(2026, 1, 31)
    config["filters"][0]["value"] = "many"
    with pytest.raises(HTTPException):
        _build_report_sql(source, config, "org")


def test_shop_orders_keep_their_vat():
    """Orders were imported with 0 % VAT on every line, so the VAT return missed them."""
    from app.features.storefront.shopify_sync import shopify_lines, woo_lines

    order = {"taxes_included": True, "line_items": [
        {"title": "Lamp", "quantity": 2, "price": "125.00", "tax_lines": [{"rate": 0.25}], "discount_allocations": [{"amount": "50.00"}]},
        {"title": "Food", "quantity": 1, "price": "106.00", "tax_lines": [{"rate": 0.06}]},
    ], "shipping_lines": [{"title": "Freight", "price": "62.50", "tax_lines": [{"rate": 0.25}]}]}
    assert [(x.line_total, x.tax_rate) for x in shopify_lines(order)] == [(160, 25), (100, 6), (50, 25)]
    order = {"line_items": [{"name": "Lamp", "quantity": 1, "total": "99.99", "total_tax": "25.00"}],
             "shipping_lines": [{"method_title": "Freight", "total": "40.00", "total_tax": "10.00"}]}
    assert [(x.line_total, x.tax_rate) for x in woo_lines(order)] == [(D("99.99"), 25), (40, 25)]


def test_woo_keeps_foreign_rates_and_takes_a_discount_off():
    from app.features.storefront.shopify_sync import woo_lines

    def one(net, tax, **more):
        return [(x.line_total, x.tax_rate) for x in woo_lines({"line_items": [{"name": "A", "total": net, "total_tax": tax}], **more})]

    assert one("100", "19") == [(100, 19)]
    assert one("100", "25.50") == [(100, D("25.50"))]
    assert one("100", "25", fee_lines=[{"name": "Discount", "total": "-20", "total_tax": "-5"}]) == [(80, 25)]


def test_a_return_is_split_by_vat_rate():
    from types import SimpleNamespace as Line

    from app.features.bookings.after_sales import split_by_vat_rate

    sold = [Line(tax_rate=D("25"), line_total=D("1000")), Line(tax_rate=D("12"), line_total=D("1000"))]
    parts = split_by_vat_rate(D("237"), sold)
    assert [(r, n, v) for r, n, v in parts] == [(25, 100, 25), (12, 100, 12)]
    assert split_by_vat_rate(D("125"), []) == [(25, 100, 25)]
