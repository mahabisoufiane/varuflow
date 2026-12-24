"""Plan gates must use the active organisation, not the user's oldest membership."""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from fastapi import Depends, FastAPI
from httpx import ASGITransport, AsyncClient
from jose import jwt

from app.config import settings
from app.database import async_session
from app.features.auth.organization import Organization, OrganizationMember, OrgPlan, OrgRole
from app.main import app as real_app
from app.middleware.plan_check import (
    check_resource_limit,
    require_feature,
    require_module,
    require_plan,
)


async def _count_five(org_id, db) -> int:
    return 5


gates = FastAPI()
for path, gate in {
    "/module": require_module("inventory"),
    "/plan": require_plan(OrgPlan.PRO),
    "/feature": require_feature("esign"),
    # FREE allows 3 users and PRO 20, so a count of 5 shows which plan was read.
    "/limit": check_resource_limit("max_users", _count_five),
}.items():
    gates.add_api_route(path, lambda: {"ok": True}, dependencies=[Depends(gate)])


async def _two_orgs_one_user(home: OrgPlan, other: OrgPlan):
    user_id = uuid.uuid4()
    now = datetime.now(timezone.utc)
    ids = []
    async with async_session() as db:
        for plan, joined in ((home, now - timedelta(days=30)), (other, now)):
            org = Organization(id=uuid.uuid4(), name=f"Gate {plan.value}", org_number="556000-7777", plan=plan)
            db.add_all([org, OrganizationMember(
                org_id=org.id, user_id=user_id, role=OrgRole.OWNER, created_at=joined,
            )])
            ids.append(org.id)
        await db.commit()
    return user_id, ids[0], ids[1]


@pytest_asyncio.fixture
async def cleanup():
    org_ids: list[uuid.UUID] = []
    yield org_ids
    async with async_session() as db:
        for org_id in org_ids:
            await db.delete(await db.get(Organization, org_id))
        await db.commit()


async def _get(app, path: str, user_id: uuid.UUID, org_id: uuid.UUID | None):
    token = jwt.encode(
        {"sub": str(user_id), "exp": datetime.now(timezone.utc) + timedelta(minutes=5)},
        settings.SUPABASE_JWT_SECRET, "HS256",
    )
    headers = {"Authorization": f"Bearer {token}"}
    if org_id:
        headers["X-Branch-Org-Id"] = str(org_id)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        return await client.get(path, headers=headers)


@pytest.mark.asyncio
@pytest.mark.parametrize("path", ["/module", "/plan", "/feature"])
async def test_paid_home_org_does_not_unlock_a_free_org(cleanup, path):
    user, home, other = await _two_orgs_one_user(OrgPlan.PRO, OrgPlan.FREE)
    cleanup.extend([home, other])
    assert (await _get(gates, path, user, None)).status_code == 200
    res = await _get(gates, path, user, other)
    assert res.status_code == 403, res.text


@pytest.mark.asyncio
@pytest.mark.parametrize("path", ["/module", "/plan", "/feature"])
async def test_free_home_org_does_not_block_a_paid_org(cleanup, path):
    user, home, other = await _two_orgs_one_user(OrgPlan.FREE, OrgPlan.PRO)
    cleanup.extend([home, other])
    assert (await _get(gates, path, user, None)).status_code == 403
    res = await _get(gates, path, user, other)
    assert res.status_code == 200, res.text


@pytest.mark.asyncio
async def test_header_for_a_foreign_org_does_not_borrow_its_plan(cleanup):
    user, home, other = await _two_orgs_one_user(OrgPlan.FREE, OrgPlan.FREE)
    stranger, paid, paid_other = await _two_orgs_one_user(OrgPlan.PRO, OrgPlan.PRO)
    cleanup.extend([home, other, paid, paid_other])
    res = await _get(gates, "/module", user, paid)
    assert res.status_code == 403, res.text


@pytest.mark.asyncio
async def test_resource_limit_uses_the_active_org(cleanup):
    from app.services.plan_limits import get_limit

    assert get_limit(OrgPlan.FREE, "max_users") < 5 < get_limit(OrgPlan.PRO, "max_users") * 0.8
    user, home, other = await _two_orgs_one_user(OrgPlan.PRO, OrgPlan.FREE)
    cleanup.extend([home, other])
    assert (await _get(gates, "/limit", user, None)).status_code == 200
    res = await _get(gates, "/limit", user, other)
    assert res.status_code == 403, res.text
    assert res.json()["detail"]["code"] == "PLAN_LIMIT_EXCEEDED"


@pytest.mark.asyncio
async def test_real_route_refuses_the_free_active_org(cleanup):
    user, home, other = await _two_orgs_one_user(OrgPlan.PRO, OrgPlan.FREE)
    cleanup.extend([home, other])
    res = await _get(real_app, "/api/inventory/products", user, other)
    assert res.status_code == 403, res.text
    assert res.json()["detail"]["code"] == "MODULE_NOT_IN_PLAN"
