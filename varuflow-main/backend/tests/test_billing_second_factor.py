"""Billing checkout/portal: an enrolled second factor must be presented.

Requests carry real signed Supabase-style tokens so the whole auth chain runs.
Only Stripe and the Supabase admin lookup are faked.
"""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import httpx
import pyotp
import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from jose import jwt

from app.config import settings
from app.database import async_session
from app.features.auth.models import AuthUser
from app.features.auth.organization import Organization, OrganizationMember, OrgPlan, OrgRole
from app.features.billing import billing
from app.main import app
from app.services import subscription_billing

SECRET = "JBSWY3DPEHPK3PXP"
ROUTES = ["/api/billing/checkout", "/api/billing/portal"]


@pytest_asyncio.fixture
async def world(monkeypatch):
    """A FREE org with a Stripe customer, its owner, and faked Stripe + Supabase."""
    session_obj = SimpleNamespace(url="https://stripe.test/s")
    fake = SimpleNamespace(
        Subscription=SimpleNamespace(list=lambda **kw: {"data": []}),
        checkout=SimpleNamespace(Session=SimpleNamespace(create=lambda **kw: session_obj)),
        billing_portal=SimpleNamespace(Session=SimpleNamespace(create=lambda **kw: session_obj)),
    )
    monkeypatch.setattr(billing.settings, "STRIPE_SECRET_KEY", "sk_test_x")
    monkeypatch.setattr(billing.settings, "STRIPE_PRO_PRICE_ID", "price_x")
    monkeypatch.setattr(billing, "_stripe", lambda: fake)
    monkeypatch.setattr(subscription_billing, "_stripe", lambda: fake)

    state = SimpleNamespace(supabase={"status": 200, "factors": []})

    def handler(request: httpx.Request) -> httpx.Response:
        cfg = state.supabase
        if cfg["status"] != 200:
            return httpx.Response(cfg["status"], json=cfg.get("body", {}))
        uid = request.url.path.rsplit("/", 1)[-1]
        return httpx.Response(200, json={"id": uid, "factors": cfg["factors"]})

    monkeypatch.setattr(settings, "SUPABASE_URL", "http://supabase.test")
    monkeypatch.setattr(settings, "SUPABASE_SERVICE_KEY", "service-key")
    real_client = httpx.AsyncClient

    def client_with_fake_supabase(*args, **kwargs):
        if "transport" not in kwargs:
            kwargs["transport"] = httpx.MockTransport(handler)
        return real_client(*args, **kwargs)

    monkeypatch.setattr(httpx, "AsyncClient", client_with_fake_supabase)

    org = Organization(
        id=uuid.uuid4(), name="Billing MFA AB", org_number="556000-4444",
        plan=OrgPlan.FREE, stripe_customer_id=f"cus_{uuid.uuid4().hex[:8]}",
    )
    owner_id = uuid.uuid4()
    async with async_session() as db:
        db.add_all([org, OrganizationMember(org_id=org.id, user_id=owner_id, role=OrgRole.OWNER)])
        await db.commit()
    state.org_id, state.owner_id = org.id, owner_id
    yield state
    async with async_session() as db:
        for model, key in ((AuthUser, owner_id), (Organization, org.id)):
            row = await db.get(model, key)
            if row:
                await db.delete(row)
        await db.commit()


async def _enrol_app_totp(user_id: uuid.UUID) -> None:
    async with async_session() as db:
        db.add(AuthUser(
            id=user_id, email=f"{user_id}@test.varuflow.local",
            hashed_password="$2b$12$" + "x" * 53, is_email_verified=True,
            totp_enabled=True, totp_secret=SECRET,
        ))
        await db.commit()


async def _post(state, path: str, *, aal: str | None = "aal1", code: str | None = None):
    claims = {
        "sub": str(state.owner_id), "email": "owner@test.varuflow.local",
        "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
    }
    if aal:
        claims["aal"] = aal
    headers = {"Authorization": "Bearer " + jwt.encode(claims, settings.SUPABASE_JWT_SECRET, "HS256")}
    if code:
        headers["X-TOTP-Code"] = code
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        return await client.post(path, headers=headers)


def _wrong_code() -> str:
    totp = pyotp.TOTP(SECRET)
    now = datetime.now(timezone.utc)
    valid = {totp.at(now, offset) for offset in (-1, 0, 1, 2)}
    return next(c for c in ("000000", "111111", "222222", "333333", "444444") if c not in valid)


@pytest.mark.asyncio
@pytest.mark.parametrize("path", ROUTES)
async def test_owner_without_any_factor_is_not_locked_out(world, path):
    res = await _post(world, path)
    assert res.status_code == 200, res.text


@pytest.mark.asyncio
@pytest.mark.parametrize("path", ROUTES)
async def test_unverified_supabase_factor_does_not_count(world, path):
    world.supabase["factors"] = [{"id": "f1", "factor_type": "totp", "status": "unverified"}]
    res = await _post(world, path)
    assert res.status_code == 200, res.text


@pytest.mark.asyncio
async def test_user_unknown_to_supabase_has_no_supabase_factor(world):
    world.supabase = {"status": 404, "body": {"error_code": "user_not_found"}}
    res = await _post(world, "/api/billing/portal")
    assert res.status_code == 200, res.text


@pytest.mark.asyncio
@pytest.mark.parametrize("path", ROUTES)
async def test_supabase_factor_required_at_aal1(world, path):
    world.supabase["factors"] = [{"id": "f1", "factor_type": "totp", "status": "verified"}]
    for aal in ("aal1", None):
        res = await _post(world, path, aal=aal)
        assert res.status_code == 403, res.text
        assert res.json()["detail"]["code"] == "MFA_REQUIRED"
        assert res.json()["detail"]["methods"] == ["supabase"]
    assert (await _post(world, path, aal="aal2")).status_code == 200


@pytest.mark.asyncio
@pytest.mark.parametrize("path", ROUTES)
async def test_app_totp_required(world, path):
    await _enrol_app_totp(world.owner_id)
    res = await _post(world, path)
    assert res.status_code == 403, res.text
    assert res.json()["detail"]["methods"] == ["app_totp"]

    res = await _post(world, path, code=_wrong_code())
    assert res.status_code == 403, res.text
    assert res.json()["detail"]["code"] == "MFA_INVALID_CODE"

    res = await _post(world, path, code=pyotp.TOTP(SECRET).now())
    assert res.status_code == 200, res.text


@pytest.mark.asyncio
async def test_app_totp_guessing_locks_out(world):
    await _enrol_app_totp(world.owner_id)
    for _ in range(5):
        await _post(world, "/api/billing/portal", code=_wrong_code())
    res = await _post(world, "/api/billing/portal", code=pyotp.TOTP(SECRET).now())
    assert res.status_code == 429, res.text
    assert res.json()["detail"]["code"] == "MFA_LOCKED"


@pytest.mark.asyncio
async def test_fails_closed_when_supabase_cannot_answer(world):
    world.supabase = {"status": 500}
    res = await _post(world, "/api/billing/portal")
    assert res.status_code == 502, res.text
    assert res.json()["detail"]["code"] == "MFA_CHECK_UNAVAILABLE"
    # A session that already proved a second factor needs no lookup.
    assert (await _post(world, "/api/billing/portal", aal="aal2")).status_code == 200


def test_browser_may_send_the_code_header():
    from starlette.middleware.cors import CORSMiddleware

    cors = next(m for m in app.user_middleware if m.cls is CORSMiddleware)
    assert "X-TOTP-Code" in cors.kwargs["allow_headers"]
