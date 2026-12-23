"""Stripe messages: check that they are real, and book an invoice payment."""
from __future__ import annotations

import json
import logging
import uuid
from datetime import date
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.features.invoicing.models import Invoice, InvoiceStatus, Payment, PaymentMethod
from app.services.invoice_balance import invoice_due

log = logging.getLogger(__name__)

MAX_BYTES = 256 * 1024  # real events are far smaller


def verified_event(payload: bytes, signature: str, secrets: list[str]) -> dict:
    """The event as a plain dict, or a 4xx. Each Stripe endpoint has its own secret, so several may be tried.

    A plain dict on purpose: what the library returns changed type between its versions.
    """
    import stripe

    if len(payload) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="Payload too large")
    for secret in filter(None, secrets):
        try:
            stripe.Webhook.construct_event(payload, signature, secret)
        except stripe.SignatureVerificationError:
            continue
        except Exception:
            raise HTTPException(status_code=400, detail="Bad payload")
        event = json.loads(payload)
        if not event.get("id"):
            raise HTTPException(status_code=400, detail="Missing event id")
        return event
    log.warning("stripe webhook: invalid signature")
    raise HTTPException(status_code=400, detail="Invalid signature")


def is_invoice_payment(event: dict) -> bool:
    """A customer paid an invoice by link. Not a company that buys a plan from us."""
    obj = event["data"]["object"]
    return (
        # The second one comes days later, for methods such as a bank debit.
        event["type"] in ("checkout.session.completed", "checkout.session.async_payment_succeeded")
        and obj.get("mode") == "payment"
        and bool((obj.get("metadata") or {}).get("invoice_id"))
    )


async def book_invoice_payment(db: AsyncSession, session: dict) -> None:
    """Record the money that arrived, once, and close the invoice when nothing is left to pay.

    Money that arrives for an invoice that is already settled is recorded too. It must be paid
    back, and nobody would know about it otherwise.
    """
    meta = session.get("metadata") or {}
    try:
        invoice_id, org_id = uuid.UUID(meta["invoice_id"]), uuid.UUID(meta["org_id"])
    except (KeyError, ValueError):
        log.error("stripe invoice payment without usable ids: %s", session.get("id"))
        return
    if session.get("payment_status") not in (None, "paid"):
        return  # a slow method such as a bank debit: another event follows
    inv = await db.scalar(
        select(Invoice).where(Invoice.id == invoice_id, Invoice.org_id == org_id).with_for_update()
    )
    if inv is None:
        log.error("stripe invoice payment for an unknown invoice: %s", invoice_id)
        return
    await book_card_money(
        db, inv,
        amount=Decimal(str(session["amount_total"])) / 100,
        currency=(session.get("currency") or inv.currency).upper(),
        reference=f"stripe:{session.get('id')}",
    )
    inv.stripe_payment_link_status = "paid"


async def book_card_money(db: AsyncSession, inv: Invoice, *, amount: Decimal, currency: str, reference: str) -> None:
    """One payment row per *reference*. The caller holds the lock on *inv*."""
    reference = reference[:255]
    if await db.scalar(select(Payment.id).where(Payment.invoice_id == inv.id, Payment.reference == reference).limit(1)):
        return
    due = await invoice_due(db, inv)
    db.add(Payment(
        org_id=inv.org_id,
        invoice_id=inv.id,
        amount=amount,
        payment_date=date.today(),
        method=PaymentMethod.CARD,
        reference=reference,
        currency=currency,
        exchange_rate=inv.exchange_rate,
    ))
    if amount >= due:
        inv.status = InvoiceStatus.PAID
    if amount > due:
        log.warning("invoice %s was paid %s above what was due", inv.id, amount - max(due, Decimal("0")))


def close_payment_link(inv: Invoice) -> None:
    """The amount changed: the old link would still ask for the old one. Best effort."""
    if not inv.stripe_checkout_session_id or inv.stripe_payment_link_status != "pending":
        return
    from app.config import settings
    if not settings.STRIPE_SECRET_KEY:
        return
    import stripe
    stripe.api_key = settings.STRIPE_SECRET_KEY
    try:
        stripe.checkout.Session.expire(inv.stripe_checkout_session_id)
        inv.stripe_payment_link_status = "expired"
    except Exception as exc:
        log.warning("payment link of invoice %s could not be closed: %s", inv.id, type(exc).__name__)
