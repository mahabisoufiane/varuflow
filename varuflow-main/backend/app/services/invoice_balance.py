"""What is still owed on an invoice. One rule for payments, reminders, aging and payment links."""
from __future__ import annotations

import uuid
from collections.abc import Iterable
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.features.invoicing.credit_note import CreditNote, CreditNoteStatus
from app.features.invoicing.models import Invoice, InvoiceStatus, Payment

ZERO = Decimal("0.00")


def payable(inv: Invoice) -> Decimal:
    """The amount to pay in all: a final invoice is lowered by the deposit already invoiced."""
    if inv.invoice_type == "final" and inv.deposit_amount:
        return max(ZERO, inv.total_sek - Decimal(inv.deposit_amount))
    return inv.total_sek


def amount_due(inv: Invoice, paid: Decimal, credited: Decimal) -> Decimal:
    return payable(inv) - paid - credited


async def settled_by_invoice(
    db: AsyncSession, invoice_ids: Iterable[uuid.UUID]
) -> dict[uuid.UUID, tuple[Decimal, Decimal]]:
    """``{invoice id: (paid, credited)}``. Drafts and voided credit notes do not count."""
    ids = list(invoice_ids)
    if not ids:
        return {}
    paid = dict((await db.execute(
        select(Payment.invoice_id, func.sum(Payment.amount))
        .where(Payment.invoice_id.in_(ids))
        .group_by(Payment.invoice_id)
    )).tuples().all())
    credited = dict((await db.execute(
        select(CreditNote.invoice_id, func.sum(CreditNote.total))
        .where(CreditNote.invoice_id.in_(ids), CreditNote.status == CreditNoteStatus.ISSUED)
        .group_by(CreditNote.invoice_id)
    )).tuples().all())
    return {i: (Decimal(paid.get(i) or 0), Decimal(credited.get(i) or 0)) for i in ids}


async def invoice_due(db: AsyncSession, inv: Invoice) -> Decimal:
    paid, credited = (await settled_by_invoice(db, [inv.id]))[inv.id]
    return amount_due(inv, paid, credited)


async def close_if_settled(db: AsyncSession, inv: Invoice) -> None:
    """Mark the invoice as paid when a credit note leaves nothing to pay."""
    if inv.status in (InvoiceStatus.SENT, InvoiceStatus.OVERDUE) and await invoice_due(db, inv) <= 0:
        inv.status = InvoiceStatus.PAID


async def reopen_after_void(db: AsyncSession, inv: Invoice, credit_total: Decimal) -> None:
    """Open the invoice again when the voided credit note was what settled it.

    An invoice marked as paid by hand has no such record, and stays paid.
    """
    due = await invoice_due(db, inv)
    if inv.status == InvoiceStatus.PAID and due > 0 >= due - credit_total:
        inv.status = InvoiceStatus.SENT
