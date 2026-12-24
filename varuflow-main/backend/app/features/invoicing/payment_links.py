"""Invoicing routes: Stripe payment links + invoice payment webhook."""
import logging
import uuid

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Request,
)
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.database import get_db
from app.services import card_payments
from app.middleware.auth import get_current_member
from .models import (
    Invoice,
    InvoiceStatus,
)

from app.services.invoice_balance import invoice_due
from app.services.stripe_events import book_invoice_payment, is_invoice_payment, verified_event

from ._shared import (
    _check_invoice_email_cooldown,
    _org,
)

log = logging.getLogger(__name__)
router = APIRouter()

# Stripe counts these in hundredths. Others (JPY, KWD) count differently and would be charged wrongly.
_TWO_DECIMALS = {"sek", "eur", "nok", "dkk", "gbp", "usd", "chf", "pln", "czk", "ron", "sar", "aed", "qar", "mad", "egp"}


# ── Stripe payment link ────────────────────────────────────────────────────────

class PaymentLinkOut(BaseModel):
    url: str
    status: str


@router.post("/invoices/{invoice_id}/payment-link", response_model=PaymentLinkOut)
async def create_payment_link(
    invoice_id: uuid.UUID,
    ctx: tuple = Depends(get_current_member),
    db: AsyncSession = Depends(get_db),
):
    """Create a Stripe Checkout session and email the payment link to the customer."""
    from app.config import settings
    from app.services.email import send_payment_link_email

    card_payments.require_open()
    if not settings.STRIPE_SECRET_KEY:
        raise HTTPException(status_code=503, detail="Stripe not configured — add STRIPE_SECRET_KEY")

    org_id = _org(ctx)
    try:
        # Lock the invoice row so two concurrent /payment-link calls can't
        # both create a Stripe Checkout session and both overwrite the
        # stored id — the orphaned session would never get its status
        # updated via webhook against this invoice.
        result = await db.execute(
            select(Invoice)
            .options(selectinload(Invoice.customer), selectinload(Invoice.line_items))
            .where(Invoice.id == invoice_id, Invoice.org_id == org_id)
            .with_for_update()
        )
        inv = result.scalar_one_or_none()
        if not inv:
            raise HTTPException(status_code=404, detail="Invoice not found")
        if inv.status == InvoiceStatus.PAID:
            raise HTTPException(status_code=422, detail="Invoice is already paid")
        # Block payment links on DRAFT invoices. A DRAFT is a work-in-progress
        # document — line items, totals and due dates can still be edited by
        # the seller. Emailing a customer a Stripe checkout URL for an
        # unfinished invoice lets them pay against a figure the org hasn't
        # formally issued, and any later edit to the invoice would leave the
        # collected amount disagreeing with the bookkept total (a BFL
        # audit-trail violation). Force the seller to mark it SENT first.
        if inv.status == InvoiceStatus.DRAFT:
            raise HTTPException(
                status_code=422,
                detail="Cannot create a payment link for a DRAFT invoice — mark it Sent first",
            )
        if not inv.customer.email:
            raise HTTPException(status_code=422, detail="Customer has no email address")

        # Reuse an existing pending link if we already created one — avoids
        # generating multiple Stripe sessions for the same invoice on
        # repeated clicks and gives a consistent URL if the customer already
        # received it by email.
        #
        # Stripe Checkout sessions auto-expire 24 h after creation. Without
        # verifying the session is still "open" we would keep handing the
        # customer the same dead URL for days after the first click, and
        # they'd land on a Stripe error page with no recourse. Round-trip
        # to Stripe to confirm the session is still usable; if it expired,
        # fall through and mint a fresh one.
        if inv.stripe_payment_link_url and inv.stripe_payment_link_status == "pending":
            import stripe as _stripe_early
            _stripe_early.api_key = settings.STRIPE_SECRET_KEY
            try:
                existing = _stripe_early.checkout.Session.retrieve(inv.stripe_checkout_session_id)
                existing_status = existing["status"]
                same = existing["amount_total"] == int(await invoice_due(db, inv) * 100)
                if existing_status == "open" and not same:
                    # A payment or a credit note changed the amount since the link was made.
                    _stripe_early.checkout.Session.expire(inv.stripe_checkout_session_id)
                    existing_status = "expired"
                if existing_status == "open":
                    return PaymentLinkOut(url=inv.stripe_payment_link_url, status="pending")
                if existing_status == "complete":
                    # The customer has already completed this checkout —
                    # either the webhook has already fired (in which case
                    # inv.status == PAID would have short-circuited above)
                    # or it is in-flight and about to arrive. Either way
                    # minting a fresh Stripe session here would generate
                    # a SECOND payment URL for the same invoice and
                    # invite the customer to pay a second time. Return
                    # the existing URL with a "paid" marker so the UI
                    # can surface "awaiting confirmation" instead of a
                    # "pay now" button. Persist the marker so later
                    # clicks short-circuit without another Stripe call.
                    return PaymentLinkOut(url=inv.stripe_payment_link_url, status="paid")
                # Otherwise the session is "expired" (or an unknown state);
                # mark it and fall through to create a new session below.
                inv.stripe_payment_link_status = "expired"
            except Exception as e:
                # If Stripe is briefly unreachable, returning the cached URL
                # is still safer than 502'ing the user — a short window of
                # potentially-stale links is acceptable for transient errors.
                log.warning(
                    "payment_link session retrieve failed | org_id=%s | invoice=%s | err=%s",
                    org_id, invoice_id, str(e),
                )
                return PaymentLinkOut(url=inv.stripe_payment_link_url, status="pending")

        # Outbound-email throttle — stop an abusive session from triggering
        # a flood of Stripe session creations + customer emails.
        _check_invoice_email_cooldown(org_id, invoice_id, "payment_link")

        import stripe
        stripe.api_key = settings.STRIPE_SECRET_KEY

        # Charge the REMAINING balance, not the full invoice total. If the
        # customer already made a partial payment via /payments (e.g. a
        # manually recorded bank transfer), the prior code would bill the
        # full gross again via Stripe, and the subsequent
        # stripe_invoice_webhook would insert a full-amount Payment row
        # on top of the existing partial. Result: total recorded payments
        # > invoice total, a Swedish bokföringslagen audit violation and
        # a confused customer double-charged. Compute remaining here and
        # reject if nothing is owed (covers the race where a last manual
        # payment closed the balance between the PAID-status check above
        # and this point — we hold the row lock but payments may have
        # been recorded inside the same transaction window by an earlier
        # call that already committed).
        # Credit notes and an invoiced deposit lower it too.
        remaining = await invoice_due(db, inv)
        if remaining <= 0:
            raise HTTPException(
                status_code=422,
                detail="Invoice is already fully paid — no payment link needed.",
            )
        currency = (inv.currency or "SEK").lower()
        if currency not in _TWO_DECIMALS:
            raise HTTPException(status_code=422, detail=f"Payment links cannot be made in {inv.currency}")
        amount_ore = int(remaining * 100)  # remaining balance, in the invoice's currency
        # Where the customer lands. They have no login, so it is a public page.
        paid_page = f"{settings.FRONTEND_URL}/{'sv' if currency == 'sek' else 'en'}/invoice-paid"
        try:
            session = stripe.checkout.Session.create(
                mode="payment",
                currency=currency,
                line_items=[{
                    "price_data": {
                        "currency": currency,
                        "unit_amount": amount_ore,
                        "product_data": {
                            "name": f"Invoice {inv.invoice_number}",
                            "description": f"Due {inv.due_date}",
                        },
                    },
                    "quantity": 1,
                }],
                customer_email=inv.customer.email,
                metadata={"invoice_id": str(inv.id), "org_id": str(org_id)},
                success_url=paid_page,
                cancel_url=f"{paid_page}?cancelled=1",
            )
        except stripe.StripeError as e:
            log.error(
                "payment_link stripe_error | org_id=%s | invoice=%s | err=%s",
                org_id, invoice_id, str(e),
            )
            raise HTTPException(status_code=502, detail="Payment provider temporarily unavailable")

        inv.stripe_checkout_session_id = session.id
        inv.stripe_payment_link_url = session.url
        inv.stripe_payment_link_status = "pending"
        await db.commit()

        # Email the payment link (best-effort — don't fail the request if
        # email delivery has a hiccup; the link is still saved).
        try:
            # Fetch the org for the "From" header. Deferred until here so
            # we don't pay for the lookup when the customer has no email.
            from app.features.auth.organization import Organization as _Organization
            _org_row = await db.get(_Organization, org_id)
            _org_name = _org_row.name if _org_row else "Varuflow"
            await send_payment_link_email(
                to_email=inv.customer.email,
                customer_name=inv.customer.company_name,
                invoice_number=inv.invoice_number,
                # Show the REMAINING balance the link actually charges —
                # not `inv.total_sek`. A partially-paid invoice would
                # otherwise tell the customer "Pay 10 000 SEK" while the
                # Stripe session only bills the outstanding 3 000 SEK,
                # confusing the customer and breaking reconciliation
                # with their own accounts-payable records.
                total_sek=f"{remaining:.2f}",
                currency=inv.currency,
                due_date=str(inv.due_date),
                payment_url=session.url,
                org_name=_org_name,
            )
        except Exception as e:
            log.warning(
                "payment_link email failed | org_id=%s | invoice=%s | err=%s",
                org_id, invoice_id, str(e),
            )

        return PaymentLinkOut(url=session.url, status="pending")
    except HTTPException:
        raise
    except Exception as e:
        log.error("payment_link failed | org_id=%s | invoice=%s | err=%s", org_id, invoice_id, str(e))
        raise HTTPException(status_code=500, detail="Internal server error")


@router.get("/invoices/{invoice_id}/payment-link", response_model=PaymentLinkOut)
async def get_payment_link(
    invoice_id: uuid.UUID,
    ctx: tuple = Depends(get_current_member),
    db: AsyncSession = Depends(get_db),
):
    card_payments.require_open()
    org_id = _org(ctx)
    result = await db.execute(
        select(Invoice).where(Invoice.id == invoice_id, Invoice.org_id == org_id)
    )
    inv = result.scalar_one_or_none()
    if not inv or not inv.stripe_payment_link_url:
        raise HTTPException(status_code=404, detail="No payment link found")
    return PaymentLinkOut(url=inv.stripe_payment_link_url, status=inv.stripe_payment_link_status or "pending")



# ── Stripe webhook (invoice payment) ──────────────────────────────────────────
# On its own router: the other one asks for a login, which Stripe does not have.

public_router = APIRouter(prefix="/api/invoicing", tags=["invoicing"])


@public_router.post("/webhooks/stripe", status_code=200)
async def stripe_invoice_webhook(
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Book invoice payments. The billing webhook does the same, so one Stripe endpoint is enough."""
    from app.config import settings

    secrets = [settings.STRIPE_INVOICE_WEBHOOK_SECRET, settings.STRIPE_WEBHOOK_SECRET]
    if not any(secrets):
        raise HTTPException(status_code=503, detail="Webhook secret not configured")
    event = verified_event(await request.body(), request.headers.get("stripe-signature", ""), secrets)
    if is_invoice_payment(event):
        try:
            await book_invoice_payment(db, event["data"]["object"])
            await db.commit()
        except Exception:
            await db.rollback()
            log.exception("stripe invoice webhook failed | event_id=%s", event["id"])
            raise HTTPException(status_code=500, detail="Webhook processing failed; will be retried")
    return {"received": True}
