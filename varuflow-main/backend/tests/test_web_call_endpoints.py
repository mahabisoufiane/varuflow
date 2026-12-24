"""Endpoints the web app calls that were missing or always failed.

Covers GET /api/integrations/ai/context, GET /api/invoicing/installments,
the day filter and check-in status on booking appointments, and
POST /api/uploads. Every read is checked against a second organisation.
"""
from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

import pytest
import pytest_asyncio

from app.features.auth.organization import OrgPlan
from app.features.bookings.models import Appointment, Service, Staff
from app.features.inventory.models import Product, StockLevel, Warehouse
from app.features.invoicing.models import Customer, Invoice, InvoiceStatus

TODAY = date.today()


@pytest_asyncio.fixture
async def pro_orgs(db_session, two_orgs):
    for side in ("a", "b"):
        two_orgs[side]["org"].plan = OrgPlan.PRO
    await db_session.commit()
    return two_orgs


async def _overdue_invoice(db, org, number: str, days: int = 10) -> Invoice:
    customer = Customer(id=uuid.uuid4(), org_id=org.id, company_name=f"Kund {number}")
    db.add(customer)
    await db.flush()
    invoice = Invoice(
        id=uuid.uuid4(), org_id=org.id, customer_id=customer.id, invoice_number=number,
        issue_date=TODAY - timedelta(days=days + 30), due_date=TODAY - timedelta(days=days),
        status=InvoiceStatus.SENT, subtotal=Decimal("800"), vat_amount=Decimal("200"),
        total_sek=Decimal("1000"),
    )
    db.add(invoice)
    await db.commit()
    return invoice


@pytest.mark.asyncio
async def test_ai_context_counts_everything_and_is_org_scoped(db_session, pro_orgs, client_factory):
    org = pro_orgs["a"]["org"]
    # The prompt lists only the 3 most overdue; the count must not stop there.
    for n in range(4):
        await _overdue_invoice(db_session, org, f"CTX-{uuid.uuid4().hex[:8]}", days=n + 1)
    warehouse = Warehouse(id=uuid.uuid4(), org_id=org.id, name="Main")
    products = [
        Product(id=uuid.uuid4(), org_id=org.id, name=f"Vara {n}", sku=f"CTX-{uuid.uuid4().hex[:8]}",
                purchase_price=Decimal("1"), sell_price=Decimal("2"), reorder_level=10, is_active=True)
        for n in range(6)
    ]
    db_session.add_all([warehouse, *products])
    await db_session.flush()
    db_session.add_all([
        StockLevel(org_id=org.id, product_id=p.id, warehouse_id=warehouse.id, quantity=1) for p in products
    ])
    await db_session.commit()

    async with client_factory(pro_orgs["a"]["member"]) as client:
        res = await client.get("/api/integrations/ai/context")
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["overdue_count"] == 4
    assert body["low_stock_count"] == 6
    assert len(body["top_low_stock_names"]) == 5
    assert body["month_delta_pct"] is None

    async with client_factory(pro_orgs["b"]["member"]) as client:
        other = (await client.get("/api/integrations/ai/context")).json()
    assert other["overdue_count"] == 0
    assert other["low_stock_count"] == 0


@pytest.mark.asyncio
async def test_ai_context_needs_pro_plan(db_session, two_orgs, client_factory):
    two_orgs["a"]["org"].plan = OrgPlan.FREE
    await db_session.commit()
    async with client_factory(two_orgs["a"]["member"]) as client:
        res = await client.get("/api/integrations/ai/context")
    assert res.status_code in (402, 403)


@pytest.mark.asyncio
async def test_installment_plans_are_listed_per_invoice_and_org(db_session, pro_orgs, client_factory):
    invoice = await _overdue_invoice(db_session, pro_orgs["a"]["org"], f"INS-{uuid.uuid4().hex[:8]}")

    async with client_factory(pro_orgs["a"]["member"]) as client:
        created = await client.post(f"/api/invoicing/invoices/{invoice.id}/installments?parts=4&interval_days=30")
        assert created.status_code == 201, created.text
        res = await client.get("/api/invoicing/installments")
    assert res.status_code == 200, res.text
    [plan] = res.json()
    assert plan["invoice_id"] == str(invoice.id)
    assert plan["invoice_number"] == invoice.invoice_number
    assert plan["installment_count"] == 4
    assert plan["paid_count"] == 0
    assert Decimal(str(plan["total_sek"])) == Decimal("1000")
    assert plan["status"] == "overdue"

    async with client_factory(pro_orgs["b"]["member"]) as client:
        assert (await client.get("/api/invoicing/installments")).json() == []


@pytest.mark.asyncio
async def test_appointments_day_filter_and_check_in(db_session, pro_orgs, client_factory):
    org = pro_orgs["a"]["org"]
    staff = Staff(id=uuid.uuid4(), org_id=org.id, name="Leila")
    service = Service(id=uuid.uuid4(), org_id=org.id, name="Cut", duration_minutes=30)
    db_session.add_all([staff, service])
    await db_session.flush()
    noon = datetime.now(timezone.utc).replace(hour=12, minute=0, second=0, microsecond=0)
    appts = [
        Appointment(id=uuid.uuid4(), org_id=org.id, service_id=service.id, staff_id=staff.id,
                    start_time=noon + timedelta(days=d), end_time=noon + timedelta(days=d, minutes=30))
        for d in (-1, 0, 1)
    ]
    db_session.add_all(appts)
    await db_session.commit()
    today_id = str(appts[1].id)
    day = {
        "start_from": noon.replace(hour=0).isoformat(),
        "start_to": (noon.replace(hour=0) + timedelta(days=1)).isoformat(),
    }

    async with client_factory(pro_orgs["a"]["member"]) as client:
        listed = await client.get("/api/bookings/appointments", params=day)
        assert [a["id"] for a in listed.json()] == [today_id]
        done = await client.post(f"/api/bookings/appointments/{today_id}/status", json={"status": "checked_in"})
        assert done.status_code == 200, done.text
        assert done.json()["status"] == "checked_in"
        bad = await client.post(f"/api/bookings/appointments/{today_id}/status", json={"status": "nonsense"})
        assert bad.status_code == 422

    async with client_factory(pro_orgs["b"]["member"]) as client:
        assert (await client.get("/api/bookings/appointments", params=day)).json() == []
        foreign = await client.post(f"/api/bookings/appointments/{today_id}/status", json={"status": "checked_in"})
    assert foreign.status_code == 404


@pytest.mark.asyncio
async def test_upload_stores_the_file_under_the_callers_org(db_session, pro_orgs, client_factory, monkeypatch):
    from app.routers import uploads

    seen: dict = {}

    async def _fake_store(content, path, mime_type):
        seen["path"] = path
        return f"https://files.test/{path}"

    monkeypatch.setattr(uploads, "_upload_to_supabase", _fake_store)
    async with client_factory(pro_orgs["a"]["member"]) as client:
        res = await client.post("/api/uploads", files={"file": ("pod.jpg", b"jpeg-bytes", "image/jpeg")})
    assert res.status_code == 200, res.text
    assert seen["path"].startswith(f"{pro_orgs['a']['org'].id}/")
    assert res.json()["url"].endswith(".jpg")
