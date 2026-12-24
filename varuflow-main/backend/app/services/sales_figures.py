"""Sales figures shared by the reports, goals, forecasts and widgets.

One place, so that every screen gives the same answer. Amounts are in the company's own currency.
"""
from __future__ import annotations

import uuid
from datetime import date
from decimal import Decimal

from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.features.inventory.models import Product, StockLevel
from app.features.invoicing.credit_note import CreditNote, CreditNoteStatus
from app.features.invoicing.models import Invoice, InvoiceLineItem, InvoiceStatus, Payment
from app.services.invoice_balance import amount_due, settled_by_invoice
from app.services.local_time import local_today

ZERO = Decimal("0")
OPEN = (InvoiceStatus.SENT, InvoiceStatus.OVERDUE)


def _sent(org_id: uuid.UUID | str, start: date, end: date) -> list:
    return [
        Invoice.org_id == org_id,
        Invoice.deleted_at.is_(None),
        Invoice.status != InvoiceStatus.DRAFT,
        Invoice.issue_date.between(start, end),
    ]


async def invoiced(db: AsyncSession, org_id, start: date, end: date) -> tuple[Decimal, Decimal, int]:
    """``(with VAT, without VAT, number of invoices)`` sent in the period, less what was credited.

    A final invoice holds the whole job, so the deposit that was invoiced before is taken off.
    """
    deposit = case(
        ((Invoice.invoice_type == "final") & (Invoice.total_sek > 0), func.coalesce(Invoice.deposit_amount, 0)), else_=0
    )
    gross, net, count = (await db.execute(
        select(
            func.sum((Invoice.total_sek - deposit) * Invoice.exchange_rate),
            func.sum(
                (Invoice.subtotal - deposit * Invoice.subtotal / func.nullif(Invoice.total_sek, 0)) * Invoice.exchange_rate
            ),
            func.count(),
        ).where(*_sent(org_id, start, end))
    )).one()
    rate = func.coalesce(Invoice.exchange_rate, 1)
    credit_gross, credit_net = (await db.execute(
        select(func.sum(CreditNote.total * rate), func.sum(CreditNote.subtotal * rate))
        .select_from(CreditNote)
        .outerjoin(Invoice, CreditNote.invoice_id == Invoice.id)
        .where(
            CreditNote.org_id == org_id, CreditNote.status == CreditNoteStatus.ISSUED,
            CreditNote.issue_date.between(start, end),
        )
    )).one()
    return (
        Decimal(gross or 0) - Decimal(credit_gross or 0),
        Decimal(net or 0) - Decimal(credit_net or 0),
        count,
    )


async def collected(db: AsyncSession, org_id, start: date, end: date) -> Decimal:
    """Money that customers paid in the period."""
    return Decimal(await db.scalar(
        select(func.sum(Payment.amount * Payment.exchange_rate))
        .where(Payment.org_id == org_id, Payment.payment_date.between(start, end))
    ) or 0)


async def gross_margin(db: AsyncSession, org_id, start: date, end: date) -> tuple[Decimal, Decimal]:
    """``(sales, cost of those goods)`` without VAT, for lines whose purchase price is known."""
    sales, cost = (await db.execute(
        select(
            func.sum(InvoiceLineItem.line_total * Invoice.exchange_rate),
            func.sum(InvoiceLineItem.quantity * Product.purchase_price),
        )
        .join(Invoice, InvoiceLineItem.invoice_id == Invoice.id)
        .join(Product, InvoiceLineItem.product_id == Product.id)
        .where(*_sent(org_id, start, end), Product.purchase_price > 0)
    )).one()
    return Decimal(sales or 0), Decimal(cost or 0)


async def still_to_receive(db: AsyncSession, org_id, *, overdue_only: bool = False) -> list[tuple[date, Decimal]]:
    """``(due date, amount left to pay)`` for every open invoice, less payments, credits and deposits."""
    where = [Invoice.org_id == org_id, Invoice.deleted_at.is_(None), Invoice.status.in_(OPEN)]
    if overdue_only:
        # The status changes at night, so an invoice due yesterday can still say SENT.
        where.append(Invoice.due_date < local_today())
    open_invoices = (await db.scalars(select(Invoice).where(*where))).all()
    settled = await settled_by_invoice(db, [i.id for i in open_invoices])
    found = [(i.due_date, amount_due(i, *settled[i.id]) * i.exchange_rate) for i in open_invoices]
    return [(due, left) for due, left in found if left > ZERO]


async def low_stock_count(db: AsyncSession, org_id) -> int:
    """The same rule as the stock page: the warehouse's own limit, or else the product's."""
    limit = func.coalesce(func.nullif(StockLevel.min_threshold, 0), Product.reorder_level, 0)
    return await db.scalar(
        select(func.count())
        .select_from(StockLevel)
        .join(Product, StockLevel.product_id == Product.id)
        .where(
            Product.org_id == org_id, Product.deleted_at.is_(None), Product.is_active.is_(True),
            limit > 0, StockLevel.quantity < limit,
        )
    ) or 0
