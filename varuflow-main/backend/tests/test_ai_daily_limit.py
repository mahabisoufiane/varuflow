"""The daily AI allowance is stored in the database, per organisation."""
from __future__ import annotations

import asyncio
import uuid
from datetime import datetime, timezone

import pytest
import pytest_asyncio
from fastapi import HTTPException
from sqlalchemy import select

from app.database import async_session
from app.features.ai.ai_usage import DailyAiUsage
from app.features.auth.organization import Organization, OrgPlan
from app.features.integrations import integrations
from app.services.plan_limits import RESOURCE_AI_CALLS_PER_DAY, get_limit

LIMIT = get_limit(OrgPlan.PRO, RESOURCE_AI_CALLS_PER_DAY)


@pytest_asyncio.fixture
async def org_id():
    async with async_session() as db:
        org = Organization(id=uuid.uuid4(), name="AI limit AB", org_number="556000-8888", plan=OrgPlan.PRO)
        db.add(org)
        await db.commit()
    yield org.id
    async with async_session() as db:
        await db.delete(await db.get(Organization, org.id))
        await db.commit()


async def _call(org_id, plan=OrgPlan.PRO) -> int:
    """One request on its own session, as on any replica. Returns the HTTP status."""
    async with async_session() as db:
        try:
            await integrations._check_ai_call_limit(db, org_id, plan)
        except HTTPException as exc:
            return exc.status_code
    return 200


async def _seed(org_id, count: int) -> None:
    async with async_session() as db:
        db.add(DailyAiUsage(org_id=org_id, usage_date=datetime.now(timezone.utc).date(), count=count))
        await db.commit()


async def _stored(org_id) -> int | None:
    async with async_session() as db:
        return await db.scalar(select(DailyAiUsage.count).where(DailyAiUsage.org_id == org_id))


@pytest.mark.asyncio
async def test_calls_are_written_to_the_database(org_id):
    assert await _call(org_id) == 200
    assert await _call(org_id) == 200
    assert await _stored(org_id) == 2


@pytest.mark.asyncio
async def test_limit_holds_for_a_fresh_process(org_id):
    """Usage recorded elsewhere (before a restart, or by another replica) counts."""
    await _seed(org_id, LIMIT)
    assert await _call(org_id) == 403
    assert await _stored(org_id) == LIMIT


@pytest.mark.asyncio
async def test_concurrent_requests_cannot_overshoot(org_id):
    await _seed(org_id, LIMIT - 3)
    results = await asyncio.gather(*(_call(org_id) for _ in range(12)))
    assert sorted(results) == [200] * 3 + [403] * 9
    assert await _stored(org_id) == LIMIT


@pytest.mark.asyncio
async def test_the_whole_allowance_is_usable(org_id):
    """Passing 80 % of the limit must not fail the request."""
    await _seed(org_id, int(LIMIT * 0.8))
    assert await _call(org_id) == 200


@pytest.mark.asyncio
async def test_unlimited_plan_counts_without_blocking(org_id):
    await _seed(org_id, 10_000)
    assert await _call(org_id, OrgPlan.ENTERPRISE) == 200
    assert await _stored(org_id) == 10_001


@pytest.mark.asyncio
async def test_plan_without_ai_is_refused(org_id):
    assert await _call(org_id, OrgPlan.FREE) == 403
    assert await _stored(org_id) is None
