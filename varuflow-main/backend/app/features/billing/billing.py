"""Stripe billing: subscription checkout, webhook, customer portal."""
import logging
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import DateTime, String, func, select
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Mapped, mapped_column

from app.config import settings
from app.database import Base, get_db
from app.middleware.auth import get_current_member
from app.features.auth.organization import OrgPlan, OrgRole, Organization, SubscriptionPause
from app.services.audit import log_action
from app.services.plan_access import TIER_PROFESSIONAL, TIER_STARTER
from app.services.stripe_events import book_invoice_payment, is_invoice_payment, verified_event
from app.services.subscription_billing import (
    BillingUnavailable,
    find_subscription_id,
    live_status,
    pause_charging,
    resume_charging,
)
from app.services.subscription_pause import can_pause_plan
from app.services.second_factor import TOTP_HEADER, require_enrolled_second_factor

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/billing", tags=["billing"])


# ── Idempotency model ─────────────────────────────────────────────────────────

class StripeProcessedEvent(Base):
    """Tracks Stripe webhook events already processed.

    Prevents duplicate processing if Stripe retries the same event (e.g. due
    to a transient 500).  event_id is unique so a second INSERT will fail with
    IntegrityError — we catch that and return 200 immediately.
    """
    __tablename__ = "stripe_processed_events"

    id:       Mapped[uuid.UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    event_id: Mapped[str]       = mapped_column(String(100), nullable=False, unique=True, index=True)
    # Populated at insert time by the DB. Used by the token_cleanup scheduler
    # to prune entries past Stripe's 30-day replay window.
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


# ── Helpers ───────────────────────────────────────────────────────────────────

def _org(ctx: tuple) -> uuid.UUID:
    _, member = ctx
    return member.org_id


def _stripe():
    try:
        import stripe
        stripe.api_key = settings.STRIPE_SECRET_KEY
        return stripe
    except ImportError:
        raise HTTPException(status_code=503, detail="Stripe not configured")


# ── Schemas ───────────────────────────────────────────────────────────────────

class CheckoutRequest(BaseModel):
    plan: str = Field(default="professional", pattern=r"^(starter|professional)$")
    interval: str = Field(default="month", pattern=r"^(month|year)$")


class CheckoutResponse(BaseModel):
    url: str


class PortalResponse(BaseModel):
    url: str


# ── Price ID resolver ─────────────────────────────────────────────────────────

def _price_id_for_plan(plan: str, interval: str = "month") -> str:
    """Return the Stripe price ID for the requested tier and interval.

    A price that is not set up is refused. It never falls back to another price:
    choosing Starter once charged the Professional price that way.
    Enterprise is handled via contact-sales and never reaches checkout.
    """
    price_id = {
        ("starter", "month"): settings.STRIPE_STARTER_PRICE_ID,
        ("professional", "month"): settings.STRIPE_PRO_PRICE_ID,
        ("starter", "year"): settings.STRIPE_STARTER_YEARLY_PRICE_ID,
        ("professional", "year"): settings.STRIPE_PRO_YEARLY_PRICE_ID,
    }.get((plan, interval), "")
    if not price_id:
        raise HTTPException(
            status_code=409,
            detail={
                "code": "PRICE_NOT_CONFIGURED",
                "message": f"{plan.capitalize()} cannot be bought per {interval} yet.",
            },
        )
    return price_id


def _tier_of_subscription(sub: dict) -> str | None:
    """Which tier a Stripe subscription is, by its price. ``None`` when the price is not ours."""
    starter = {settings.STRIPE_STARTER_PRICE_ID, settings.STRIPE_STARTER_YEARLY_PRICE_ID} - {""}
    professional = {settings.STRIPE_PRO_PRICE_ID, settings.STRIPE_PRO_YEARLY_PRICE_ID} - {""}
    for item in (sub.get("items") or {}).get("data") or []:
        price = (item.get("price") or {}).get("id")
        if price in professional:
            return TIER_PROFESSIONAL
        if price in starter:
            return TIER_STARTER
    return None


def _give_paid_plan(org: Organization, *, subscription_id: str | None = None, tier: str | None = None) -> bool:
    """Mark *org* as paying. True when this lifted it from FREE. ENTERPRISE is never lowered to PRO."""
    lifted = org.plan == OrgPlan.FREE
    if lifted:
        org.plan = OrgPlan.PRO
    if subscription_id:
        org.stripe_subscription_id = subscription_id
    if tier and org.plan == OrgPlan.PRO:
        org.plan_tier = tier
    if org.trial_started_at is not None and org.trial_converted_at is None:
        org.trial_converted_at = datetime.now(timezone.utc)
    return lifted


@router.get("/options")
async def billing_options(_: tuple = Depends(get_current_member)):
    """Which plans can be bought now, so the web app shows no button that leads to an error."""
    ready = bool(settings.STRIPE_SECRET_KEY)
    return {
        "starter": {
            "month": ready and bool(settings.STRIPE_STARTER_PRICE_ID),
            "year": ready and bool(settings.STRIPE_STARTER_YEARLY_PRICE_ID),
        },
        "professional": {
            "month": ready and bool(settings.STRIPE_PRO_PRICE_ID),
            "year": ready and bool(settings.STRIPE_PRO_YEARLY_PRICE_ID),
        },
    }


async def _still_live(subscription_id: str | None) -> bool:
    """Events can arrive late. An old "active" must not give the plan back after the subscription ended."""
    if not subscription_id:
        return False
    return await live_status(subscription_id) in ("active", "trialing")


# ── Checkout ──────────────────────────────────────────────────────────────────

@router.post("/checkout", response_model=CheckoutResponse)
async def create_checkout_session(
    body: CheckoutRequest = CheckoutRequest(),
    ctx: tuple = Depends(get_current_member),
    db: AsyncSession = Depends(get_db),
    totp_code: str | None = Header(default=None, alias=TOTP_HEADER),
):
    """Create a Stripe Checkout session for a paid plan upgrade.

    Accepts an optional ``plan`` body field ("starter" or "professional").
    Both resolve to OrgPlan.PRO in the database; the difference is the
    Stripe price charged.

    Owner-only: starting a subscription or changing the payment method must
    be the data-controller's decision. A non-owner could otherwise upgrade
    the org (billed to whoever completes checkout) or create a duplicate
    subscription in parallel with the existing one.
    """
    if not settings.STRIPE_SECRET_KEY:
        raise HTTPException(status_code=503, detail="Stripe not configured")

    stripe = _stripe()
    org_id = _org(ctx)
    current_user, member = ctx
    if member.role != OrgRole.OWNER:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the organization owner can manage billing")
    await require_enrolled_second_factor(current_user, totp_code, db)
    org = await db.get(Organization, org_id)
    if not org:
        raise HTTPException(status_code=404, detail="Organization not found")
    # Block a second checkout while a subscription is already live.
    if org.plan == OrgPlan.ENTERPRISE or (org.plan == OrgPlan.PRO and org.stripe_customer_id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Organization is already on a paid plan. Use the customer portal to manage the subscription.",
        )

    price_id = _price_id_for_plan(body.plan, body.interval)
    # Also when our plan says FREE: after a failed payment the old subscription can still be alive,
    # and a second one would charge twice.
    try:
        running = await find_subscription_id(org)
    except BillingUnavailable:
        raise HTTPException(status_code=502, detail="The payment provider did not answer. Please try again.")
    if running:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "SUBSCRIPTION_EXISTS", "message": "There is a subscription already. Update the card there instead."},
        )

    try:
        checkout_kwargs: dict = {
            "mode": "subscription",
            "line_items": [{"price": price_id, "quantity": 1}],
            "metadata": {"org_id": str(org_id), "plan": body.plan},
            "success_url": f"{settings.PORTAL_BASE_URL}/settings?upgraded=1",
            "cancel_url": f"{settings.PORTAL_BASE_URL}/settings",
        }
        if not org.stripe_customer_id:
            # Known before the first purchase, so a second checkout in another tab finds the first one.
            customer = stripe.Customer.create(
                email=current_user.get("email") or None,
                name=org.name,
                metadata={"org_id": str(org_id)},
                idempotency_key=f"customer-{org_id}",
            )
            org.stripe_customer_id = customer.id
            await db.commit()
        checkout_kwargs["customer"] = org.stripe_customer_id
        session = stripe.checkout.Session.create(**checkout_kwargs)
    except HTTPException:
        raise
    except Exception as e:
        log.error("stripe checkout failed", extra={"org_id": str(org_id), "error": str(e)})
        raise HTTPException(status_code=502, detail="Failed to create checkout session")

    return CheckoutResponse(url=session.url)


# ── Customer portal ───────────────────────────────────────────────────────────

@router.post("/portal", response_model=PortalResponse)
async def create_portal_session(
    ctx: tuple = Depends(get_current_member),
    db: AsyncSession = Depends(get_db),
    totp_code: str | None = Header(default=None, alias=TOTP_HEADER),
):
    """Create a Stripe Customer Portal session for managing subscriptions.

    Owner-only: the portal exposes cancellation, payment-method changes
    and invoice downloads — all data-controller responsibilities.
    """
    if not settings.STRIPE_SECRET_KEY:
        raise HTTPException(status_code=503, detail="Stripe not configured")

    stripe = _stripe()
    org_id = _org(ctx)
    current_user, member = ctx
    if member.role != OrgRole.OWNER:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the organization owner can manage billing")
    await require_enrolled_second_factor(current_user, totp_code, db)
    org = await db.get(Organization, org_id)
    if not org or not org.stripe_customer_id:
        raise HTTPException(status_code=400, detail="No Stripe customer found. Upgrade first.")

    try:
        session = stripe.billing_portal.Session.create(
            customer=org.stripe_customer_id,
            return_url=f"{settings.PORTAL_BASE_URL}/settings",
        )
    except Exception as e:
        log.error("stripe portal failed", extra={"org_id": str(org_id), "error": str(e)})
        raise HTTPException(status_code=502, detail="Failed to create portal session")

    return PortalResponse(url=session.url)


# ── Webhook ───────────────────────────────────────────────────────────────────

@router.post("/webhook", status_code=status.HTTP_200_OK)
async def stripe_webhook(
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Handle Stripe webhook events to update org plan.

    Security:
    - Signature verified before any processing (RULE 9).
    - Idempotent: duplicate event_id is silently ignored so Stripe retries are safe.
    - Uses OrgPlan enum — raw strings would silently break plan-gated queries.
    """
    if not settings.STRIPE_SECRET_KEY or not settings.STRIPE_WEBHOOK_SECRET:
        raise HTTPException(status_code=503, detail="Stripe not configured")

    # Signature and time are checked here (RULE 9 — NEVER skip).
    event = verified_event(
        await request.body(), request.headers.get("stripe-signature", ""), [settings.STRIPE_WEBHOOK_SECRET]
    )
    event_id   = event["id"]
    event_type = event["type"]

    # ── 2. Idempotency check ─────────────────────────────────────────────────
    # Insert-first pattern with ON CONFLICT DO NOTHING so two concurrent
    # deliveries of the same event_id can never both pass the check and
    # both process. Only the INSERT that actually wrote the row proceeds.
    from sqlalchemy.dialects.postgresql import insert as pg_insert
    ins = (
        pg_insert(StripeProcessedEvent.__table__)
        .values(event_id=event_id)
        .on_conflict_do_nothing(index_elements=["event_id"])
    )
    result = await db.execute(ins)
    if result.rowcount == 0:
        log.info("stripe webhook: duplicate event ignored", extra={"event_id": event_id})
        await db.commit()  # release the row-lock / transaction
        return {"received": True}

    # ── 3. Process event ─────────────────────────────────────────────────────
    try:
        if is_invoice_payment(event):
            await book_invoice_payment(db, event["data"]["object"])

        elif event_type == "checkout.session.completed" and event["data"]["object"].get("mode") == "subscription":
            session_obj = event["data"]["object"]
            org_id      = session_obj.get("metadata", {}).get("org_id")
            customer_id = session_obj.get("customer")
            if org_id:
                org = await db.get(Organization, uuid.UUID(org_id))
                if org:
                    old_id, new_id = org.stripe_subscription_id, session_obj.get("subscription")
                    if old_id and new_id and old_id != new_id and await live_status(old_id) in ("active", "trialing", "past_due"):
                        # Two checkouts were finished. Keep both numbers on record: one must be refunded by hand.
                        log.error("org %s has two live subscriptions: %s and %s", org.id, old_id, new_id)
                        await log_action(
                            db,
                            action="billing.duplicate_subscription",
                            org_id=org.id,
                            target_type="organization",
                            target_id=str(org.id),
                            extra={"kept": new_id, "to_cancel": old_id},
                        )
                    _give_paid_plan(
                        org,
                        subscription_id=session_obj.get("subscription"),
                        tier=(session_obj.get("metadata") or {}).get("plan"),
                    )
                    org.stripe_customer_id = customer_id or org.stripe_customer_id
                    log.info("org upgraded to PRO", extra={"org_id": org_id, "event_id": event_id})
                    await log_action(
                        db,
                        action="billing.plan_upgraded",
                        org_id=org.id,
                        target_type="organization",
                        target_id=str(org.id),
                        extra={"event_id": event_id, "stripe_customer": customer_id, "plan": "PRO"},
                    )

        elif event_type in ("customer.subscription.deleted", "customer.subscription.paused"):
            sub_obj = event["data"]["object"]
            customer_id = sub_obj.get("customer")
            if customer_id:
                org = await db.scalar(
                    select(Organization).where(Organization.stripe_customer_id == customer_id)
                )
                # An older subscription that ends must not close the one that is being paid.
                if org and org.stripe_subscription_id in (None, sub_obj.get("id")):
                    if org.plan != OrgPlan.ENTERPRISE:  # agreed by contract, not by this subscription
                        org.plan = OrgPlan.FREE
                    org.plan_tier = None
                    if event_type == "customer.subscription.deleted":
                        org.stripe_subscription_id = None
                    log.info("org downgraded to FREE", extra={"stripe_customer": customer_id, "event_id": event_id})
                    await log_action(
                        db,
                        action="billing.plan_downgraded",
                        org_id=org.id,
                        target_type="organization",
                        target_id=str(org.id),
                        extra={"event_id": event_id, "stripe_customer": customer_id, "plan": "FREE", "reason": event_type},
                    )

        elif event_type == "customer.subscription.resumed":
            # An owner who previously paused their subscription (handled
            # above as a downgrade to FREE) has now resumed billing via
            # the Stripe customer portal. Without this branch the org
            # stays on FREE — and thus hits plan-gate 402s on every
            # PRO-only endpoint — while Stripe quietly resumes charging
            # them the PRO price every month. Mirror the upgrade side
            # of the pause/resume symmetry.
            sub_obj = event["data"]["object"]
            customer_id = sub_obj.get("customer")
            sub_status = sub_obj.get("status")
            if customer_id and sub_status in ("active", "trialing"):
                org = await db.scalar(
                    select(Organization).where(Organization.stripe_customer_id == customer_id)
                )
                if org and await _still_live(sub_obj.get("id")) and _give_paid_plan(
                    org, subscription_id=sub_obj.get("id"), tier=_tier_of_subscription(sub_obj)
                ):
                    log.info(
                        "org restored to PRO after subscription resume",
                        extra={"stripe_customer": customer_id, "event_id": event_id},
                    )
                    await log_action(
                        db,
                        action="billing.plan_upgraded",
                        org_id=org.id,
                        target_type="organization",
                        target_id=str(org.id),
                        extra={
                            "event_id": event_id,
                            "stripe_customer": customer_id,
                            "plan": "PRO",
                            "reason": "subscription.resumed",
                        },
                    )
                    # Recover any active grace period
                    from app.services.grace_period import recover_grace_period
                    await recover_grace_period(db, org.id)

        elif event_type == "customer.subscription.trial_will_end":
            # Fires 3 days before trial expires — send a reminder email.
            sub_obj = event["data"]["object"]
            customer_id = sub_obj.get("customer")
            trial_end = sub_obj.get("trial_end")
            if customer_id:
                org = await db.scalar(
                    select(Organization).where(Organization.stripe_customer_id == customer_id)
                )
                if org:
                    from app.services.email import send_trial_ending_soon_email
                    try:
                        await send_trial_ending_soon_email(org_id=org.id, trial_end_ts=trial_end)
                    except Exception as email_err:
                        log.error("trial_will_end email failed", extra={"org_id": str(org.id), "error": str(email_err)})
                    log.info("trial ending soon email sent", extra={"org_id": str(org.id), "event_id": event_id})

        elif event_type == "customer.subscription.updated":
            sub_obj = event["data"]["object"]
            customer_id = sub_obj.get("customer")
            new_status = sub_obj.get("status")
            if customer_id:
                org = await db.scalar(
                    select(Organization).where(Organization.stripe_customer_id == customer_id)
                )
                if org:
                    # Restore to PRO if subscription is active/trialing but org fell to FREE
                    # and follow a change between Starter and Professional.
                    if new_status in ("active", "trialing") and await _still_live(sub_obj.get("id")) and _give_paid_plan(
                        org, subscription_id=sub_obj.get("id"), tier=_tier_of_subscription(sub_obj)
                    ):
                        log.info("org restored to PRO via subscription.updated", extra={"org_id": str(org.id), "event_id": event_id})
                    await log_action(
                        db,
                        action="billing.subscription_updated",
                        org_id=org.id,
                        target_type="organization",
                        target_id=str(org.id),
                        extra={"event_id": event_id, "stripe_customer": customer_id, "sub_status": new_status},
                    )

        elif event_type == "invoice.payment_succeeded":
            invoice_obj = event["data"]["object"]
            customer_id = invoice_obj.get("customer")
            # subscription invoices only (billing_reason != "manual")
            billing_reason = invoice_obj.get("billing_reason", "")
            if customer_id and billing_reason in ("subscription_cycle", "subscription_create", "subscription_update"):
                org = await db.scalar(
                    select(Organization).where(Organization.stripe_customer_id == customer_id)
                )
                if org:
                    # Clear any active grace period
                    from app.services.grace_period import recover_grace_period
                    await recover_grace_period(db, org.id)
                    # Ensure org is on PRO if somehow missed
                    _give_paid_plan(org)
                    log.info("invoice payment succeeded — grace period cleared", extra={"org_id": str(org.id), "event_id": event_id})

        elif event_type == "invoice.payment_failed":
            invoice_obj = event["data"]["object"]
            customer_id = invoice_obj.get("customer")
            invoice_id = invoice_obj.get("id")
            amount_due = invoice_obj.get("amount_due")
            failure_msg = invoice_obj.get("last_finalization_error", {}).get("message", "Payment failed") if isinstance(invoice_obj.get("last_finalization_error"), dict) else "Payment failed"

            org = await db.scalar(
                select(Organization).where(Organization.stripe_customer_id == customer_id)
            )
            if org:
                from app.services.grace_period import start_grace_period, recover_grace_period
                grace = await start_grace_period(
                    db,
                    org_id=org.id,
                    failed_invoice_id=invoice_id,
                    failed_amount_cents=amount_due,
                    failure_reason=failure_msg,
                )
                log.warning(
                    "stripe invoice payment failed — grace period started",
                    extra={
                        "stripe_customer": customer_id,
                        "event_id": event_id,
                        "grace_expires_at": grace.expires_at.isoformat(),
                    },
                )
            else:
                log.warning("stripe invoice.payment_failed for unknown customer", extra={"stripe_customer": customer_id, "event_id": event_id})

        else:
            log.debug("stripe webhook: unhandled event type", extra={"event_type": event_type})

    except HTTPException:
        raise
    except Exception as e:
        log.error("stripe webhook: processing error", extra={"event_id": event_id, "event_type": event_type, "error": str(e)})
        # Roll back so the idempotency row isn't committed — Stripe will
        # retry and we'll have a fresh attempt.
        await db.rollback()
        raise HTTPException(status_code=500, detail="Internal server error")

    await db.commit()

    return {"received": True}


# ── Subscription pause / resume ───────────────────────────────────────────────

class PauseStatusOut(BaseModel):
    is_paused: bool
    paused_at: datetime | None
    pause_ends_at: datetime | None
    pause_reminder_sent_at: datetime | None
    days_remaining: int | None


class PauseHistoryOut(BaseModel):
    id: uuid.UUID
    started_at: datetime
    ended_at: datetime | None
    scheduled_resume_at: datetime
    reason: str | None
    resume_reason: str | None
    actor_user_id: uuid.UUID | None
    model_config = {"from_attributes": True}


class PauseCreate(BaseModel):
    days: int = Field(..., ge=1, le=90, description="Number of days to pause (1–90)")
    reason: str | None = Field(None, max_length=128)


@router.get("/pause/status", response_model=PauseStatusOut)
async def get_pause_status(
    ctx: tuple = Depends(get_current_member),
    db: AsyncSession = Depends(get_db),
):
    """Return whether the subscription is currently paused and when it resumes."""
    org_id = _org(ctx)
    try:
        org = await db.get(Organization, org_id)
        if not org:
            raise HTTPException(status_code=404, detail="Organization not found")
        days_remaining: int | None = None
        if org.is_paused and org.pause_ends_at:
            delta = org.pause_ends_at - datetime.now(timezone.utc)
            days_remaining = max(0, delta.days)
        return PauseStatusOut(
            is_paused=bool(org.is_paused),
            paused_at=org.paused_at,
            pause_ends_at=org.pause_ends_at,
            pause_reminder_sent_at=org.pause_reminder_sent_at,
            days_remaining=days_remaining,
        )
    except HTTPException:
        raise
    except Exception as e:
        log.error(f"get_pause_status failed: {e}", extra={"org_id": str(org_id)})
        raise HTTPException(status_code=500, detail="Internal server error")


@router.get("/pause/history", response_model=list[PauseHistoryOut])
async def get_pause_history(
    ctx: tuple = Depends(get_current_member),
    db: AsyncSession = Depends(get_db),
):
    """Return the last 50 pause windows for this organisation."""
    org_id = _org(ctx)
    try:
        result = await db.execute(
            select(SubscriptionPause)
            .where(SubscriptionPause.org_id == org_id)
            .order_by(SubscriptionPause.started_at.desc())
            .limit(50)
        )
        return result.scalars().all()
    except Exception as e:
        log.error(f"get_pause_history failed: {e}", extra={"org_id": str(org_id)})
        raise HTTPException(status_code=500, detail="Internal server error")


@router.post("/pause", status_code=200)
async def pause_subscription(
    body: PauseCreate,
    ctx: tuple = Depends(get_current_member),
    db: AsyncSession = Depends(get_db),
):
    """Pause the subscription for 1–90 days. Owner/Admin only."""
    _, member = ctx
    if member.role not in (OrgRole.OWNER, OrgRole.ADMIN):
        raise HTTPException(status_code=403, detail="Owner or Admin required")
    org_id = _org(ctx)
    try:
        org = await db.get(Organization, org_id, with_for_update=True)
        if not org:
            raise HTTPException(status_code=404, detail="Organization not found")
        if org.is_paused:
            raise HTTPException(status_code=409, detail="Subscription is already paused")
        if not can_pause_plan(org.plan.value):
            raise HTTPException(status_code=409, detail="There is no paid plan to pause")
        now = datetime.now(timezone.utc)
        scheduled_resume = now + timedelta(days=body.days)
        # Stripe first: if it cannot stop charging, nothing is paused here either.
        try:
            await pause_charging(org, scheduled_resume)
        except BillingUnavailable as e:
            log.error("pause at Stripe failed: %s", e, extra={"org_id": str(org_id)})
            raise HTTPException(status_code=502, detail="The payment provider did not answer. Nothing was paused.")
        org.is_paused = True
        org.paused_at = now
        org.pause_ends_at = scheduled_resume
        pause_row = SubscriptionPause(
            org_id=org_id,
            scheduled_resume_at=scheduled_resume,
            reason=body.reason,
            actor_user_id=member.user_id,
        )
        db.add(pause_row)
        await log_action(
            db,
            action="billing.pause",
            org_id=org_id,
            target_type="organization",
            target_id=str(org_id),
            extra={"days": body.days, "reason": body.reason},
        )
        await db.commit()
        return {"ok": True, "resume_at": scheduled_resume.isoformat()}
    except HTTPException:
        raise
    except Exception as e:
        log.error(f"pause_subscription failed: {e}", extra={"org_id": str(org_id)})
        raise HTTPException(status_code=500, detail="Internal server error")


@router.post("/resume", status_code=200)
async def resume_subscription(
    ctx: tuple = Depends(get_current_member),
    db: AsyncSession = Depends(get_db),
):
    """Resume a paused subscription immediately. Owner/Admin only."""
    _, member = ctx
    if member.role not in (OrgRole.OWNER, OrgRole.ADMIN):
        raise HTTPException(status_code=403, detail="Owner or Admin required")
    org_id = _org(ctx)
    try:
        org = await db.get(Organization, org_id, with_for_update=True)
        if not org:
            raise HTTPException(status_code=404, detail="Organization not found")
        if not org.is_paused:
            raise HTTPException(status_code=409, detail="Subscription is not paused")
        try:
            await resume_charging(org)
        except BillingUnavailable as e:
            log.error("resume at Stripe failed: %s", e, extra={"org_id": str(org_id)})
            raise HTTPException(status_code=502, detail="The payment provider did not answer. Please try again.")
        now = datetime.now(timezone.utc)
        org.is_paused = False
        org.paused_at = None
        org.pause_ends_at = None
        org.pause_reminder_sent_at = None
        active_row = await db.scalar(
            select(SubscriptionPause)
            .where(
                SubscriptionPause.org_id == org_id,
                SubscriptionPause.ended_at.is_(None),
            )
            .limit(1)
        )
        if active_row:
            active_row.ended_at = now
            active_row.resume_reason = "manual"
        await log_action(
            db,
            action="billing.resume",
            org_id=org_id,
            target_type="organization",
            target_id=str(org_id),
            extra={},
        )
        await db.commit()
        return {"ok": True}
    except HTTPException:
        raise
    except Exception as e:
        log.error(f"resume_subscription failed: {e}", extra={"org_id": str(org_id)})
        raise HTTPException(status_code=500, detail="Internal server error")
