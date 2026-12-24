"""Erasure must remove customer contacts and WhatsApp numbers, not the books."""
from __future__ import annotations

import uuid
from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy import select

from app.database import async_session
from app.features.customers.customer_contact import CustomerContact
from app.features.invoicing.models import Customer, Invoice, InvoiceStatus


@pytest.mark.asyncio
async def test_erasure_removes_contacts_and_whatsapp_but_keeps_invoices(two_orgs, client_factory):
    ids = {}
    async with async_session() as db:
        for key in ("a", "b"):
            org_id = two_orgs[key]["org"].id
            customer = Customer(
                id=uuid.uuid4(), org_id=org_id, company_name=f"Kund {key}",
                email=f"{key}@kund.test", whatsapp_number="+46701234567",
            )
            db.add(customer)
            await db.flush()
            contact = CustomerContact(
                id=uuid.uuid4(), org_id=org_id, customer_id=customer.id,
                name="Anna Andersson", email="anna@kund.test", phone="+46700000001",
            )
            invoice = Invoice(
                id=uuid.uuid4(), org_id=org_id, customer_id=customer.id,
                invoice_number=f"INV-{uuid.uuid4().hex[:8]}", issue_date=date.today(),
                due_date=date.today(), status=InvoiceStatus.PAID,
                subtotal=Decimal("100"), vat_amount=Decimal("25"), total_sek=Decimal("125"),
            )
            db.add_all([contact, invoice])
            ids[key] = (customer.id, contact.id, invoice.id)
        await db.commit()

    try:
        async with client_factory(two_orgs["a"]["member"]) as client:
            res = await client.delete("/api/gdpr/organization", headers={"X-Confirm-Delete": "DELETE"})
        assert res.status_code == 204, res.text

        async with async_session() as db:
            customer_id, contact_id, invoice_id = ids["a"]
            customer = await db.get(Customer, customer_id)
            assert customer.whatsapp_number is None
            assert customer.email is None
            assert await db.get(CustomerContact, contact_id) is None
            invoice = await db.get(Invoice, invoice_id)
            assert invoice is not None and invoice.total_sek == Decimal("125")

            other_customer, other_contact, _ = ids["b"]
            assert (await db.get(Customer, other_customer)).whatsapp_number == "+46701234567"
            assert (await db.get(CustomerContact, other_contact)).name == "Anna Andersson"
    finally:
        # Invoices protect their customer from deletion; remove them before teardown.
        async with async_session() as db:
            org_ids = [two_orgs[k]["org"].id for k in ("a", "b")]
            for invoice in await db.scalars(select(Invoice).where(Invoice.org_id.in_(org_ids))):
                await db.delete(invoice)
            await db.commit()
