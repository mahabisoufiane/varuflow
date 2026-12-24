"""Tell Stripe to stop or start charging. Pausing in our database alone would keep charging.

The Stripe library blocks, so each call runs in a thread.
"""
from __future__ import annotations

import asyncio
import logging
from datetime import datetime

from app.config import settings
from app.services.subscription_pause import build_pause_command, build_resume_command

log = logging.getLogger(__name__)

# A subscription that has ended cannot be paused or resumed.
_LIVE = ("active", "trialing", "past_due", "unpaid")


class BillingUnavailable(Exception):
    """Stripe did not answer or refused. Nothing was changed on our side."""


def _stripe():
    import stripe

    stripe.api_key = settings.STRIPE_SECRET_KEY
    return stripe


async def _call(fn, *args, **kwargs):
    try:
        return await asyncio.to_thread(fn, *args, **kwargs)
    except Exception as exc:
        raise BillingUnavailable(type(exc).__name__) from exc


async def live_status(subscription_id: str) -> str:
    """Stripe's word for this subscription now: ``active``, ``past_due``, ``canceled``…

    ``missing`` when Stripe does not know the id, for example one from test mode.
    """
    try:
        return (await _call(_stripe().Subscription.retrieve, subscription_id))["status"]
    except BillingUnavailable as exc:
        if getattr(exc.__cause__, "code", None) == "resource_missing":
            return "missing"
        raise


async def find_subscription_id(org) -> str | None:
    """The live subscription of *org*. ``None`` when nobody is being charged.

    The stored id can be missing (older customers) or ended (a message from Stripe that never
    arrived), so Stripe is asked, and the right id is kept.
    """
    if not org.stripe_subscription_id and not org.stripe_customer_id:
        return None
    if not settings.STRIPE_SECRET_KEY:
        raise BillingUnavailable("not_configured")
    if org.stripe_subscription_id and await live_status(org.stripe_subscription_id) in _LIVE:
        return org.stripe_subscription_id
    org.stripe_subscription_id = None
    if org.stripe_customer_id:
        found = await _call(_stripe().Subscription.list, customer=org.stripe_customer_id, status="all", limit=10)
        for sub in found["data"]:
            if sub["status"] in _LIVE:
                org.stripe_subscription_id = sub["id"]
                return sub["id"]
    return None


async def pause_charging(org, resumes_at: datetime) -> None:
    sub_id = await find_subscription_id(org)
    if sub_id is None:
        return
    cmd = build_pause_command(sub_id, resumes_at)
    await _call(_stripe().Subscription.modify, cmd.subscription_id, pause_collection=cmd.pause_collection)


async def resume_charging(org) -> None:
    """Start charging again. ``org.paused_at`` must still be set.

    A period that began during the pause was never charged. Then a new period starts today;
    otherwise one day of pause over the renewal date would give a whole month for nothing.
    A period that began after the pause is charged by Stripe already and is left alone. The
    idempotency key keeps a second try, after a lost answer, from starting another period.
    """
    sub_id = await find_subscription_id(org)
    if sub_id is None:
        return
    began = _period_start(await _call(_stripe().Subscription.retrieve, sub_id))
    extra = {}
    if began and org.paused_at and org.pause_ends_at and (
        org.paused_at.timestamp() <= began < org.pause_ends_at.timestamp()
    ):
        extra = {
            "billing_cycle_anchor": "now",
            "proration_behavior": "none",
            "idempotency_key": f"resume-{sub_id}-{int(org.paused_at.timestamp())}",
        }
    cmd = build_resume_command(sub_id)
    await _call(_stripe().Subscription.modify, cmd.subscription_id, pause_collection=cmd.pause_collection or "", **extra)


def _period_start(sub) -> int | None:
    """On the subscription in older Stripe versions, on its first item in newer ones."""
    for read in (lambda: sub["current_period_start"], lambda: sub["items"]["data"][0]["current_period_start"]):
        try:
            return read()
        except (KeyError, IndexError, TypeError):
            continue
    return None


async def subscription_status(org) -> str | None:
    """Stripe's word for the live subscription of *org*, ``None`` when there is none."""
    sub_id = await find_subscription_id(org)
    return await live_status(sub_id) if sub_id else None
