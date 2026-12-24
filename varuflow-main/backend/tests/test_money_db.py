"""Invoices, credit notes, VAT and reports against a real PostgreSQL.

These paths passed every test with stand-ins and still failed on the first real request.
"""
from __future__ import annotations

import uuid
from datetime import date, timedelta
from decimal import Decimal as D

import pytest
import pytest_asyncio
from sqlalchemy import select, text

from app.features.auth.organization import Organization, OrganizationMember, OrgPlan, OrgRole
from app.features.expenses.models import Expense, ExpenseStatus
from app.features.inventory.models import Product
from app.features.invoicing.models import Customer, Invoice, InvoiceLineItem, InvoiceStatus, Payment, PaymentMethod
from app.services.local_time import local_today
from tests.conftest import remove_company

TODAY = date.today()


class Shop:
    """A company with every module with one customer and one product."""

    def __init__(self, db, client, org, member, customer, product):
        self.db, self.client, self.org, self.member, self.customer, self.product = db, client, org, member, customer, product
        self.count = 0

    async def invoice(self, net="1000", *, status=InvoiceStatus.SENT, day=TODAY, due=None, qty=1, **more) -> Invoice:
        self.count += 1
        net = D(net)
        inv = Invoice(
            org_id=self.org.id, customer_id=self.customer.id, invoice_number=f"T-{self.count}",
            issue_date=day, due_date=due or day + timedelta(days=30), status=status,
            subtotal=net, vat_amount=net * D("0.25"), total_sek=net * D("1.25"), **more,
        )
        inv.line_items = [InvoiceLineItem(
            product_id=self.product.id, description="Goods", quantity=D(qty), unit_price=net / D(qty),
            tax_rate=D("25"), line_total=net,
        )]
        self.db.add(inv)
        await self.db.commit()
        return inv

    async def pay(self, inv, amount, day=TODAY):
        self.db.add(Payment(org_id=self.org.id, invoice_id=inv.id, amount=D(amount), payment_date=day,
                            method=PaymentMethod.BANK_TRANSFER, currency="SEK", exchange_rate=D("1")))
        await self.db.commit()

    async def status(self, inv) -> InvoiceStatus:
        return await self.db.scalar(select(Invoice.status).where(Invoice.id == inv.id))

    async def ok(self, method, url, code=200, **kw):
        res = await self.client.request(method, url, **kw)
        assert res.status_code == code, f"{method} {url}: {res.status_code} {res.text}"
        return res.json() if res.content else None

    async def credit(self, inv, net):
        note = await self.ok("POST", "/api/credit-notes", 201, json={
            "customer_id": str(self.customer.id), "invoice_id": str(inv.id), "issue_date": TODAY.isoformat(),
            "lines": [{"description": "Return", "quantity": "1", "unit_price": net, "tax_rate": "25"}],
        })
        return await self.ok("POST", f"/api/credit-notes/{note['id']}/issue")

    async def boxes(self) -> dict[str, D]:
        out = await self.ok("GET", f"/api/accounting/vat-return?country=SE&from={TODAY}&to={TODAY}")
        return {b["label"]: D(str(b["amount"])) for b in out["boxes"]}


@pytest_asyncio.fixture
async def shop(db_session, client_factory):
    org = Organization(id=uuid.uuid4(), name="Provbolaget AB", org_number="556000-0009", plan=OrgPlan.ENTERPRISE)
    member = OrganizationMember(org_id=org.id, user_id=uuid.uuid4(), role=OrgRole.OWNER)
    customer = Customer(org_id=org.id, company_name="Kunden AB", email="kund@example.com")
    product = Product(org_id=org.id, name="Coffee", sku="C1", unit="st", purchase_price=D("60"), sell_price=D("100"),
                      tax_rate=D("25"))
    db_session.add(org)
    await db_session.flush()
    db_session.add_all([member, customer, product])
    await db_session.commit()
    org_id = org.id
    async with client_factory(member) as client:
        yield Shop(db_session, client, org, member, customer, product)
    await remove_company(db_session, org_id)


async def test_a_credit_note_closes_its_invoice_and_voiding_opens_it(shop):
    inv = await shop.invoice("1000")
    note = await shop.credit(inv, "1000")
    assert note["status"] == "ISSUED" and D(note["total"]) == D("1250") and len(note["lines"]) == 1
    assert await shop.status(inv) == InvoiceStatus.PAID
    assert len(await shop.ok("GET", "/api/credit-notes")) == 1
    await shop.ok("POST", f"/api/credit-notes/{note['id']}/void", json={"reason": "Wrong invoice"})
    assert await shop.status(inv) == InvoiceStatus.SENT


async def test_voiding_leaves_an_invoice_paid_by_hand_alone(shop):
    inv = await shop.invoice("1000", status=InvoiceStatus.PAID)
    note = await shop.credit(inv, "1000")
    await shop.ok("POST", f"/api/credit-notes/{note['id']}/void", json={"reason": "Wrong invoice"})
    assert await shop.status(inv) == InvoiceStatus.PAID


async def test_voiding_reopens_an_invoice_that_payment_and_credit_closed(shop):
    inv = await shop.invoice("1000")
    note = await shop.credit(inv, "200")
    await shop.ok("POST", f"/api/invoicing/invoices/{inv.id}/payments", 201, json={
        "amount": "1000", "payment_date": TODAY.isoformat(), "method": "BANK_TRANSFER"})
    assert await shop.status(inv) == InvoiceStatus.PAID
    await shop.ok("POST", f"/api/credit-notes/{note['id']}/void", json={"reason": "Wrong invoice"})
    assert await shop.status(inv) == InvoiceStatus.SENT


async def test_vat_return_with_deposit_and_credit(shop):
    deposit = await shop.invoice("1000", invoice_type="deposit", deposit_amount=D("1250"))
    assert (await shop.boxes())["Box 10"] == D("250")
    final = await shop.invoice("5000", invoice_type="final", parent_invoice_id=deposit.id, deposit_amount=D("1250"))
    boxes = await shop.boxes()
    assert boxes["Box 05"] == D("5000") and boxes["Box 10"] == D("1250")
    await shop.credit(final, "200")
    assert (await shop.boxes())["Box 10"] == D("1200")


async def test_a_deposit_credited_before_the_final_invoice_is_not_deducted(shop):
    deposit = await shop.invoice("1000", invoice_type="deposit", deposit_amount=D("1250"))
    await shop.credit(deposit, "1000")
    body = {
        "customer_id": str(shop.customer.id), "issue_date": TODAY.isoformat(),
        "due_date": (TODAY + timedelta(days=30)).isoformat(), "invoice_type": "final",
        "parent_invoice_id": str(deposit.id),
        "items": [{"description": "Job", "quantity": "1", "unit_price": "5000", "tax_rate": "25"}],
    }
    made = await shop.ok("POST", "/api/invoicing/invoices", 201, json=body)
    final = await shop.db.get(Invoice, uuid.UUID(made["id"]))
    assert D(final.deposit_amount or 0) == 0
    final.status = InvoiceStatus.SENT
    await shop.db.commit()
    assert (await shop.boxes())["Box 10"] == D("1250")
    # One deposit is deducted once, unless the first final invoice was credited in full.
    await shop.ok("POST", "/api/invoicing/invoices", 409, json=body)
    await shop.credit(final, "5000")
    await shop.ok("POST", "/api/invoicing/invoices", 201, json=body)


async def test_sales_count_a_deposit_once_and_leave_out_credits(shop):
    from app.services.sales_figures import invoiced

    deposit = await shop.invoice("1000", invoice_type="deposit", deposit_amount=D("1250"))
    final = await shop.invoice("5000", invoice_type="final", parent_invoice_id=deposit.id, deposit_amount=D("1250"))
    await shop.credit(final, "1000")
    assert await invoiced(shop.db, shop.org.id, TODAY, TODAY) == (5000, 4000, 2)
    data = (await shop.ok("GET", "/api/bi/widgets/revenue_trend"))["data"]
    assert [(r["revenue"], r["count"]) for r in data] == [(5000, 2)]
    assert (await shop.ok("GET", "/api/bi/widgets/top_customers"))["data"][0]["revenue"] == 5000


async def test_portal_books_one_customer_per_person_and_hour(shop):
    import asyncio
    from datetime import datetime

    from app.features.bookings.models import Service, Staff
    from app.features.portal.portal import get_portal_customer
    from app.main import app

    service = Service(org_id=shop.org.id, name="Fitting", duration_minutes=60, price=D("500"))
    every_day = {d: [{"start": "09:00", "end": "17:00"}] for d in ("mon", "tue", "wed", "thu", "fri", "sat", "sun")}
    shop.db.add_all([service, Staff(org_id=shop.org.id, name="Anna", working_hours=every_day)])
    await shop.db.commit()
    app.dependency_overrides[get_portal_customer] = lambda: (shop.customer.id, shop.org.id)

    def book(hour):
        day = datetime.combine(TODAY + timedelta(days=7), datetime.min.time())
        body = {"service_id": str(service.id), "start_time": day.replace(hour=hour).isoformat()}
        return shop.client.post("/api/portal/bookings", json=body)

    try:
        both = await asyncio.gather(book(10), book(10))
        assert sorted(r.status_code for r in both) == [201, 409], [r.text for r in both]
        assert (await book(3)).status_code == 409      # closed
        assert (await book(11)).status_code == 201
    finally:
        app.dependency_overrides.pop(get_portal_customer, None)


async def test_card_money_is_booked_once_and_closes_only_a_full_payment(shop):
    from app.services.stripe_events import book_card_money

    inv = await shop.invoice("1000")
    for _ in range(2):
        await book_card_money(shop.db, inv, amount=D("10"), currency="SEK", reference="stripe:pi_1")
        await shop.db.commit()
    assert len((await shop.db.scalars(select(Payment).where(Payment.invoice_id == inv.id))).all()) == 1
    assert await shop.status(inv) == InvoiceStatus.SENT
    await book_card_money(shop.db, inv, amount=D("1240"), currency="SEK", reference="stripe:pi_2")
    await shop.db.commit()
    assert await shop.status(inv) == InvoiceStatus.PAID


async def _year(shop):
    """Last month: 2 000 paid in time. This month: 1 000 open, 1 000 too late, one draft."""
    old = await shop.invoice("2000", status=InvoiceStatus.PAID, day=TODAY - timedelta(days=40), qty=20)
    await shop.pay(old, "2500", TODAY - timedelta(days=20))
    await shop.invoice("1000", qty=10)
    late = await shop.invoice("1000", day=TODAY - timedelta(days=35), due=TODAY - timedelta(days=5), qty=10)
    await shop.pay(late, "250", local_today())
    await shop.invoice("9999", status=InvoiceStatus.DRAFT)
    shop.db.add(Expense(org_id=shop.org.id, created_by=shop.member.user_id, amount=D("300"), currency="SEK",
                        description="Rent", expense_date=TODAY, status=ExpenseStatus.APPROVED))
    await shop.db.commit()


async def test_reports_show_real_figures(shop):
    await _year(shop)
    widget = lambda kind: shop.ok("GET", f"/api/bi/widgets/{kind}")
    assert sum(r["revenue"] for r in (await widget("revenue_trend"))["data"]) == 5000
    assert (await widget("top_customers"))["data"] == [{"name": "Kunden AB", "revenue": 5000.0}]
    assert (await widget("top_products"))["data"][0]["qty"] == 40
    assert {r["status"]: r["count"] for r in (await widget("invoice_status"))["data"]} == {"paid": 1, "sent": 2, "draft": 1}
    assert await widget("outstanding_ar") == {"count": 2, "total": 2250.0}
    assert await widget("overdue_count") == {"count": 1, "amount": 1000.0}
    assert (await widget("expense_summary"))["data"] == [{"category": "Other", "total": 300.0}]

    metrics = {m["metric"]: m["org_value"] for m in (await shop.ok("GET", "/api/bi/benchmarks"))["metrics"]}
    assert metrics["gross_margin_pct"] == 40.0          # bought for 60, sold for 100
    assert metrics["net_margin_pct"] == 32.5            # 40 % of 4 000 less 300 in costs
    assert metrics["days_sales_outstanding"] == 20.0
    await shop.ok("PATCH", "/api/bi/benchmarks/sector", json={"sector": "retail"})

    cohorts = (await shop.ok("GET", "/api/bi/cohorts"))["cohorts"]
    assert len(cohorts) == 1 and cohorts[0]["cohort_size"] == 1 and cohorts[0]["retention"][0]["rate"] == 100
    table = await shop.ok("GET", "/api/cohort-analysis?metric=retention_rate&months=12")
    assert table["cohort_sizes"] == {cohorts[0]["cohort_month"]: 1}


@pytest.mark.parametrize("source", ["invoices", "customers", "expenses", "products"])
async def test_report_builder_takes_every_field(shop, source):
    from app.features.analytics.bi import _ALLOWED_SOURCES

    await _year(shop)
    src = _ALLOWED_SOURCES[source]
    out = await shop.ok("POST", "/api/bi/reports/preview", json={"name": "x", "config": {
        "source": source, "group_by": src["fields"] + src["date_fields"],
        "aggregates": [{"fn": fn, "field": f, "alias": f"{fn}_{f}"} for f in src["numeric_fields"] for fn in ("sum", "avg")]
        + [{"fn": "count", "field": "*", "alias": "n"}],
        "filters": [{"field": src["numeric_fields"][0], "op": ">=", "value": "0"},
                    {"field": src["date_fields"][0], "op": ">=", "value": "2020-01-01"}],
        "sort_by": "n", "sort_dir": "desc",
    }})
    assert out["total"] >= 1
    if source == "invoices":
        assert sum(D(str(r["sum_outstanding_amount"])) for r in out["rows"]) == 2250


async def test_what_is_saved_can_be_opened_changed_and_deleted(shop):
    """The company id was compared as text with a UUID: every saved item was "not found"."""
    month = {"period_label": "2026", "period_start": "2026-01-01", "period_end": "2026-12-31"}
    config = {"source": "products", "group_by": ["unit"], "aggregates": [], "filters": []}
    for url, body, change in (
        ("/api/bi/dashboards", {"name": "A", "layout": []}, {"name": "B"}),
        ("/api/bi/reports", {"name": "A", "config": config}, None),
        ("/api/ceo/goals", {"name": "A", "metric_key": "revenue_total", "target_value": 10, **month}, {"name": "B"}),
        ("/api/ceo/scenarios", {"name": "A"}, {"name": "B"}),
    ):
        made = await shop.client.post(url, json=body)
        assert made.status_code in (200, 201), f"{url}: {made.text}"
        one = f"{url}/{made.json()['id']}"
        if change:
            await shop.ok("PATCH", one, json=change)
        if url.endswith("reports"):
            assert (await shop.ok("POST", f"{one}/run", json={}))["total"] == 1
        if url.endswith("scenarios"):
            await shop.ok("POST", f"{one}/run", json={})
        res = await shop.client.delete(one)
        assert res.status_code in (200, 204), f"{one}: {res.text}"


async def test_goals_scenarios_and_churn(shop):
    from app.features.analytics.kpi_goals import METRIC_KEYS, _compute_progress
    from app.features.analytics.scenario_planning import _base_forecast

    await _year(shop)
    period = (shop.db, shop.org.id)
    got = {k: await _compute_progress(*period, k, TODAY - timedelta(days=60), local_today()) for k in METRIC_KEYS}
    assert got == {
        "revenue_total": 5000, "revenue_collected": 2750, "new_customers": 1, "gross_margin_pct": 40,
        "invoice_paid_rate": 50, "outstanding_ar": 2250, "expense_total": 300, "invoices_sent": 3,
    }
    balance, inflows, burn = await _base_forecast(*period, 90)
    assert (balance, list(inflows.values()), round(burn, 2)) == (2450, [1250], 3.33)

    cid = str(shop.customer.id)
    await shop.ok("POST", "/api/growth/churn/mark-churned", json={"customer_id": cid, "churn_reason": None})
    over = await shop.ok("GET", "/api/growth/churn/overview")
    assert over["churned_customers"][0]["name"] == "Kunden AB"
    await shop.ok("POST", f"/api/growth/churn/unmark-churned?customer_id={cid}")
    assert (await shop.ok("GET", "/api/growth/churn/risk-scores"))[0]["name"] == "Kunden AB"
    assert (await shop.ok("GET", "/api/growth/churn/overview"))["summary"]["active_customers"] == 1


async def test_widgets_voice_and_experiments(shop):
    from app.features.ai.voice_shortcut import VoiceShortcut
    from app.features.analytics.growth import PricingExperiment

    await _year(shop)
    today = await shop.ok("POST", "/api/home-screen-widgets/snapshot/today_revenue/refresh")
    assert today["snapshot"]["amount"] == 250
    for kind in ("today_bookings", "low_stock"):
        assert (await shop.ok("POST", f"/api/home-screen-widgets/snapshot/{kind}/refresh"))["snapshot"]["count"] == 0

    for action in ("today_revenue", "today_bookings", "low_stock", "next_appointment"):
        cut = VoiceShortcut(org_id=shop.org.id, user_id=shop.member.user_id, platform="siri", phrase=action, action_type=action)
        shop.db.add(cut)
        await shop.db.commit()
        assert (await shop.ok("POST", f"/api/voice-shortcuts/{cut.id}/trigger"))["response"]
    for question in ("revenue this month", "refunds this month", "how many invoices last month", "customers this year"):
        await shop.ok("POST", "/api/voice/query", 201, json={"transcript": question})

    test = PricingExperiment(org_id=shop.org.id, name="Test", control_price_pct_change=D("0"), variant_price_pct_change=D("0.05"),
                             assigned_control_ids=[str(shop.customer.id)], assigned_variant_ids=[])
    shop.db.add(test)
    await shop.db.commit()
    result = await shop.ok("GET", f"/api/growth/experiments/{test.id}/results")
    assert result["control"]["total_revenue"] == 5000


async def test_group_report_and_price_suggestion(shop):
    from app.features.ai.ai_price_suggestion import AiPriceSuggestion

    await _year(shop)
    month = TODAY.strftime("%Y-%m")
    group = await shop.ok("GET", f"/api/multi-entity/consolidated/{month}")
    assert group["consolidated"]["gross_revenue"] >= 1250
    tip = AiPriceSuggestion(org_id=shop.org.id, product_id=shop.product.id, suggested_price=D("110"))
    shop.db.add(tip)
    await shop.db.commit()
    await shop.ok("POST", f"/api/ai/pricing/{tip.id}/accept", json={"apply_to_product": True})
    assert await shop.db.scalar(select(Product.sell_price).where(Product.id == shop.product.id)) == 110


async def test_an_import_over_the_limit_can_be_run_again(shop):
    from app.features.inventory.import_job import ImportJob

    shop.org.plan = OrgPlan.FREE
    job = ImportJob(org_id=shop.org.id, import_type="customers", filename="c.csv", status="mapped",
                    column_mapping={"Name": "company_name"})
    shop.db.add(job)
    await shop.db.commit()
    many = "Name\n" + "\n".join(f"Kund {i}" for i in range(500))
    res = await shop.client.post(f"/api/data-import/jobs/{job.id}/execute", files={"file": ("c.csv", many)})
    assert res.status_code == 403, res.text
    assert await shop.db.scalar(select(ImportJob.status).where(ImportJob.id == job.id)) == "mapped"


async def test_a_return_makes_a_credit_note_and_puts_the_goods_back(shop):
    from app.features.bookings.model_after_sales import ReturnRequest
    from app.features.inventory.models import StockLevel, Warehouse
    from app.features.invoicing.credit_note import CreditNote

    warehouse = Warehouse(org_id=shop.org.id, name="Lager")
    shop.db.add(warehouse)
    await shop.db.flush()
    level = StockLevel(org_id=shop.org.id, product_id=shop.product.id, warehouse_id=warehouse.id, quantity=3)
    inv = await shop.invoice("1000")
    request = ReturnRequest(org_id=shop.org.id, customer_id=shop.customer.id, invoice_id=inv.id, product_id=shop.product.id,
                            quantity=2, reason="damaged", status="pending")
    shop.db.add_all([level, request])
    await shop.db.commit()
    out = await shop.ok("POST", f"/api/after-sales/returns/{request.id}/approve", json={"refund_amount": 250})
    note = await shop.db.get(CreditNote, uuid.UUID(out["credit_note_id"]))
    assert (note.subtotal, note.tax_total, note.total) == (200, 50, 250)
    assert await shop.db.scalar(select(StockLevel.quantity).where(StockLevel.id == level.id)) == 5
