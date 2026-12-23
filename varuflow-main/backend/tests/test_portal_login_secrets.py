"""A sign-in link or code goes to the customer's inbox and nowhere else.

When the email cannot be sent (no key, provider down, quota, rejected address) the
response must not carry it: the caller has not shown that the address is theirs.
Only ENV=development may hand it back, so that it can be tried without email.
"""
import uuid
from types import SimpleNamespace

import pytest
import pytest_asyncio

from app.features.auth.organization import Organization
from app.features.portal import portal
from app.features.invoicing.models import Customer

pytestmark = pytest.mark.asyncio


@pytest_asyncio.fixture
async def email(db_session, monkeypatch):
    org = Organization(id=uuid.uuid4(), name="Seller AB", org_number="556000-0099")
    db_session.add(org)
    await db_session.commit()
    address = f"buyer-{uuid.uuid4().hex[:8]}@example.com"
    db_session.add(Customer(org_id=org.id, company_name="Buyer AB", email=address, payment_terms_days=30))
    await db_session.commit()

    async def not_sent(**_):
        return False

    monkeypatch.setattr(portal, "send_magic_link_email", not_sent)
    monkeypatch.setattr(portal, "send_portal_otp_email", not_sent)
    return address


def _request():
    return SimpleNamespace(client=SimpleNamespace(host="127.0.0.1"), headers={}, state=SimpleNamespace())


@pytest.mark.parametrize("env", ["production", "prod", "staging", ""])
async def test_failed_send_returns_no_link(email, db_session, monkeypatch, env):
    monkeypatch.setattr(portal.settings, "ENV", env)
    res = await portal.request_magic_link(portal.MagicLinkRequest(email=email), db=db_session)
    assert res.status == "sent"
    assert res.dev_magic_url is None


@pytest.mark.parametrize("env", ["production", "prod", "staging", ""])
async def test_failed_send_returns_no_code(email, db_session, monkeypatch, env):
    monkeypatch.setattr(portal.settings, "ENV", env)
    res = await portal.request_portal_otp(portal.OtpRequestBody(email=email), _request(), db=db_session)
    assert res.status == "sent"
    assert res.dev_code is None


async def test_development_still_gets_both(email, db_session, monkeypatch):
    monkeypatch.setattr(portal.settings, "ENV", "development")
    link = await portal.request_magic_link(portal.MagicLinkRequest(email=email), db=db_session)
    code = await portal.request_portal_otp(portal.OtpRequestBody(email=email), _request(), db=db_session)
    assert "/portal/auth/verify?token=" in link.dev_magic_url
    assert len(code.dev_code) == 6
