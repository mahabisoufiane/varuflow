"""A sandbox is stamped PRO for the demo; that must not unlock paid features."""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from jose import jwt
from sqlalchemy import delete, select

from app.config import settings
from app.database import async_session
from app.features.ai.ai_usage import DailyAiUsage
from app.features.auth.organization import Organization, OrganizationMember, OrgPlan, OrgRole
from app.features.invoicing.models import Invoice
from app.main import app
from app.services.plan_limits import RESOURCE_AI_CALLS_PER_DAY, get_limit

PAID_ROUTE = "/api/inventory/products"


async def _request(user_id, method: str, path: str, org_id=None, **kwargs):
    token = jwt.encode(
        {"sub": str(user_id), "exp": datetime.now(timezone.utc) + timedelta(minutes=5)},
        settings.SUPABASE_JWT_SECRET, "HS256",
    )
    headers = {"Authorization": f"Bearer {token}"}
    if org_id:
        headers["X-Branch-Org-Id"] = str(org_id)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        return await client.request(method, path, headers=headers, **kwargs)


@pytest_asyncio.fixture
async def make_user():
    """Create a user with a home org, then a sandbox through the real endpoint."""
    users: list[uuid.UUID] = []

    async def _make(plan: OrgPlan):
        user_id, home_id = uuid.uuid4(), uuid.uuid4()
        users.append(user_id)
        async with async_session() as db:
            db.add_all([
                Organization(id=home_id, name="Home AB", org_number="556000-9999", plan=plan),
                OrganizationMember(
                    org_id=home_id, user_id=user_id, role=OrgRole.OWNER,
                    created_at=datetime.now(timezone.utc) - timedelta(days=30),
                ),
            ])
            await db.commit()
        return user_id, home_id, await _create_sandbox(user_id)

    yield _make
    async with async_session() as db:
        org_ids = list(await db.scalars(
            select(OrganizationMember.org_id).where(OrganizationMember.user_id.in_(users))
        ))
        # Demo invoices protect their customers from deletion.
        await db.execute(delete(Invoice).where(Invoice.org_id.in_(org_ids)))
        await db.execute(delete(Organization).where(Organization.id.in_(org_ids)))
        await db.commit()


async def _create_sandbox(user_id) -> uuid.UUID:
    res = await _request(user_id, "POST", "/api/sandbox/create")
    assert res.status_code == 200, res.text
    return uuid.UUID(res.json()["sandbox_org_id"])


@pytest.fixture
def fake_openai(monkeypatch):
    async def _create(**kwargs):
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content="ok"))])

    class _Client:
        def __init__(self, *args, **kwargs):
            self.chat = SimpleNamespace(completions=SimpleNamespace(create=_create))

    import openai

    monkeypatch.setattr(openai, "AsyncOpenAI", _Client)
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "sk-test")


async def _chat(user_id, org_id):
    return await _request(user_id, "POST", "/api/integrations/ai/chat", org_id, json={"message": "hej"})


@pytest.mark.asyncio
async def test_free_user_gets_nothing_paid_through_a_sandbox(make_user, fake_openai):
    user, _, sandbox = await make_user(OrgPlan.FREE)
    res = await _request(user, "GET", PAID_ROUTE, sandbox)
    assert res.status_code == 403, res.text
    assert res.json()["detail"]["current_plan"] == "FREE"
    assert (await _chat(user, sandbox)).status_code == 403


@pytest.mark.asyncio
async def test_paying_user_keeps_the_sandbox(make_user, fake_openai):
    user, _, sandbox = await make_user(OrgPlan.PRO)
    assert (await _request(user, "GET", PAID_ROUTE, sandbox)).status_code == 200
    assert (await _chat(user, sandbox)).status_code == 200


@pytest.mark.asyncio
async def test_sandbox_without_a_home_org_is_free(make_user):
    user, home, sandbox = await make_user(OrgPlan.PRO)
    async with async_session() as db:
        await db.execute(delete(OrganizationMember).where(
            OrganizationMember.user_id == user, OrganizationMember.org_id == home,
        ))
        await db.commit()
    try:
        res = await _request(user, "GET", PAID_ROUTE, sandbox)
        assert res.status_code == 403, res.text
    finally:
        async with async_session() as db:
            await db.delete(await db.get(Organization, home))
            await db.commit()


@pytest.mark.asyncio
async def test_recreating_the_sandbox_gives_no_fresh_ai_allowance(make_user, fake_openai):
    user, home, sandbox = await make_user(OrgPlan.PRO)
    limit = get_limit(OrgPlan.PRO, RESOURCE_AI_CALLS_PER_DAY)
    async with async_session() as db:
        db.add(DailyAiUsage(org_id=home, usage_date=datetime.now(timezone.utc).date(), count=limit - 1))
        await db.commit()

    assert (await _chat(user, sandbox)).status_code == 200
    assert (await _chat(user, sandbox)).status_code == 403

    async with async_session() as db:
        # Demo invoices protect their customers from deletion.
        await db.execute(delete(Invoice).where(Invoice.org_id == sandbox))
        await db.commit()
    res = await _request(user, "DELETE", "/api/sandbox")
    assert res.status_code == 200, res.text
    fresh = await _create_sandbox(user)
    assert fresh != sandbox
    assert (await _chat(user, fresh)).status_code == 403
    assert (await _chat(user, None)).status_code == 403


@pytest.mark.asyncio
async def test_the_sandbox_marker_cannot_be_cleared_by_the_user(make_user):
    user, _, sandbox = await make_user(OrgPlan.FREE)
    res = await _request(
        user, "PUT", "/api/auth/org", sandbox,
        json={"company_name": "Real AB", "is_sandbox": False, "plan": "PRO"},
    )
    assert res.status_code == 200, res.text
    async with async_session() as db:
        assert (await db.get(Organization, sandbox)).is_sandbox is True
    assert (await _request(user, "GET", PAID_ROUTE, sandbox)).status_code == 403


def test_no_request_body_accepts_the_sandbox_marker():
    schema = app.openapi()
    components = schema["components"]["schemas"]
    seen: set[str] = set()

    def walk(node):
        if isinstance(node, dict):
            ref = node.get("$ref")
            if ref and ref not in seen:
                seen.add(ref)
                walk(components[ref.rsplit("/", 1)[-1]])
            assert "is_sandbox" not in node.get("properties", {})
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    for operations in schema["paths"].values():
        for operation in operations.values():
            walk(operation.get("requestBody", {}))
