"""Card payments to the companies are off until each is paid through its own Stripe account."""
from __future__ import annotations

import uuid
from types import SimpleNamespace as NS

import pytest
from fastapi import HTTPException

from app.services import card_payments


class Untouchable:
    """Stands for the database: a refused call must not get as far as using it."""
    def __getattr__(self, name):
        raise AssertionError(f"database used: {name}")


def refused(error: pytest.ExceptionInfo) -> bool:
    return error.value.status_code == 503 and error.value.detail == card_payments.CLOSED_MESSAGE


def test_card_payments_are_off():
    # Turning this on sends customers' money to Varuflow. Build Stripe Connect first.
    assert card_payments.OPEN is False


async def test_no_payment_link_can_be_made_or_fetched():
    from app.features.invoicing.payment_links import create_payment_link, get_payment_link

    for call in (create_payment_link, get_payment_link):
        with pytest.raises(HTTPException) as error:
            await call(uuid.uuid4(), ctx=(None, NS(org_id=uuid.uuid4())), db=Untouchable())
        assert refused(error)


async def test_the_online_shop_takes_no_card_and_saves_no_address():
    from app.features.storefront.storefront import checkout

    with pytest.raises(HTTPException) as error:
        await checkout("shop", str(uuid.uuid4()), body=NS(customer_email="a@b.se"), db=Untouchable())
    assert refused(error)


async def test_the_card_terminal_takes_no_card():
    from app.features.pos import mobile_terminal as terminal

    ctx = (None, NS(org_id=uuid.uuid4()))
    calls = [
        lambda: terminal.create_connection_token(ctx=ctx),
        lambda: terminal.create_terminal_payment(NS(), ctx=ctx, db=Untouchable()),
        lambda: terminal.capture_payment("pi_1", ctx=ctx, db=Untouchable()),
    ]
    for call in calls:
        with pytest.raises(HTTPException) as error:
            await call()
        assert refused(error)


def test_a_saved_link_is_neither_shown_nor_sent():
    from app.features.invoicing.schemas import InvoiceOut

    assert card_payments.link_or_none("https://checkout.stripe.com/x") is None
    assert InvoiceOut._no_link_while_closed("https://checkout.stripe.com/x") is None


async def test_no_mail_asks_for_a_card_payment(monkeypatch):
    from app.config import settings
    from app.services.cart_recovery import send_abandoned_cart_emails
    from app.services.email import send_trial_onboarding_email

    monkeypatch.setattr(settings, "RESEND_API_KEY", "test-key")
    assert await send_abandoned_cart_emails(Untouchable()) == 0
    for locale in ("en", "sv", "ar", "fr"):
        sent = await send_trial_onboarding_email(
            template_key=f"trial_day_3_{locale}", to_email="a@b.se", tokens={}, org_name="A")
        assert sent is False
