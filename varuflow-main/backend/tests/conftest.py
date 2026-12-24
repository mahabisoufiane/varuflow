"""Shared test fixtures.

These tests need a real PostgreSQL instance because the models use
Postgres-specific types (UUID, ENUM). In CI this is provided by the
`postgres` service in .github/workflows/ci.yml; locally either run
`docker compose up db` or skip the Postgres-bound tests with
`pytest -m "not postgres"`.

Fixtures:
  `db_session`    — fresh AsyncSession bound to the configured database
  `client_factory`— builds an httpx AsyncClient whose `get_current_member`
                    dependency is overridden to return a given member row.
"""
from __future__ import annotations

import os
# Force development mode so the production-config validator in app.main's
# lifespan does not abort the TestClient startup. Must run before importing
# app.main / app.config.
os.environ.setdefault("ENV", "development")
# Provide a placeholder DATABASE_URL so alembic env.py can import. Tests that
# actually need Postgres skip themselves when the engine can't connect.
os.environ.setdefault(
    "DATABASE_URL", "postgresql+asyncpg://test:test@127.0.0.1:5432/varuflow_test"
)

import uuid
from collections.abc import AsyncGenerator

import pytest
import pytest_asyncio
import sqlalchemy.ext.asyncio as _sa_asyncio
from fastapi import Depends
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.pool import NullPool

# pytest-asyncio gives every test its own event loop, and an asyncpg connection
# only works on the loop that opened it. With the app's connection pool, the
# next test got a dead connection, `_postgres_reachable()` returned False, and
# DB tests were silently skipped. Build the test engine without a pool.
_real_create_async_engine = _sa_asyncio.create_async_engine


def _create_unpooled_engine(url, **kwargs):
    for key in ("pool_size", "max_overflow", "pool_timeout", "pool_recycle", "pool_pre_ping"):
        kwargs.pop(key, None)
    return _real_create_async_engine(url, poolclass=NullPool, **kwargs)


_sa_asyncio.create_async_engine = _create_unpooled_engine
try:
    from app.database import async_session, engine, get_db
finally:
    _sa_asyncio.create_async_engine = _real_create_async_engine

from app.main import app
from app.middleware.auth import MemberCtx, get_current_member, get_current_user
from app.middleware.rate_limit import _reset_for_tests as _reset_rate_limit
from app.features.auth.organization import Organization, OrganizationMember, OrgPlan, OrgRole


@pytest.fixture(autouse=True)
def _reset_rate_limit_between_tests():
    """Per-path in-memory rate-limit counters leak across tests and cause
    spurious 429s in unrelated suites. Wipe before and after each test."""
    _reset_rate_limit()
    yield
    _reset_rate_limit()


async def _postgres_reachable() -> bool:
    try:
        async with engine.begin() as conn:
            await conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False


@pytest_asyncio.fixture
async def db_session() -> AsyncGenerator[AsyncSession, None]:
    reachable = await _postgres_reachable()
    if not reachable:
        # In CI the database is part of the job, so a skip would hide a broken run.
        if os.environ.get("CI"):
            pytest.fail("PostgreSQL not reachable in CI")
        pytest.skip("PostgreSQL not reachable — run `docker compose up db` or set DATABASE_URL")
    async with async_session() as session:
        yield session


async def remove_company(db: AsyncSession, org_id: uuid.UUID) -> None:
    """Delete a company and everything a test made for it; other tests count rows."""
    await db.rollback()
    await db.execute(text("SET LOCAL session_replication_role = replica"))
    await db.execute(text("DELETE FROM invoice_line_items WHERE invoice_id IN (SELECT id FROM invoices WHERE org_id = :o)"), {"o": org_id})
    tables = (await db.scalars(text(
        "SELECT c.table_name FROM information_schema.columns c JOIN information_schema.tables t USING (table_schema, table_name) "
        "WHERE c.column_name = 'org_id' AND c.table_schema = 'public' AND t.table_type = 'BASE TABLE' AND c.data_type = 'uuid'"
    ))).all()
    for table in tables:
        await db.execute(text(f'DELETE FROM "{table}" WHERE org_id = :o'), {"o": org_id})
    await db.execute(text("DELETE FROM organizations WHERE id = :o"), {"o": org_id})
    await db.commit()


@pytest_asyncio.fixture
async def two_orgs(db_session: AsyncSession):
    """Create two isolated organizations with one owner each."""
    # On PRO, because most modules are not part of the free plan. Tests of the free plan set it themselves.
    org_a = Organization(id=uuid.uuid4(), name="Alpha AB", org_number="556000-0001", plan=OrgPlan.PRO)
    org_b = Organization(id=uuid.uuid4(), name="Bravo AB", org_number="556000-0002", plan=OrgPlan.PRO)
    ids = (org_a.id, org_b.id)

    user_a_id = uuid.uuid4()
    user_b_id = uuid.uuid4()

    member_a = OrganizationMember(org_id=org_a.id, user_id=user_a_id, role=OrgRole.OWNER)
    member_b = OrganizationMember(org_id=org_b.id, user_id=user_b_id, role=OrgRole.OWNER)

    db_session.add_all([org_a, org_b, member_a, member_b])
    await db_session.commit()

    yield {
        "a": {"org": org_a, "user_id": user_a_id, "member": member_a},
        "b": {"org": org_b, "user_id": user_b_id, "member": member_b},
    }

    for org_id in ids:
        await remove_company(db_session, org_id)


@pytest.fixture
def client_factory():
    """Return a function that builds an auth-overridden AsyncClient.

    Usage:
        async with client_factory(member) as client:
            await client.get("/api/inventory/products")
    """
    def _build(member: OrganizationMember):
        user = {"user_id": member.user_id, "email": "test@varuflow.local"}

        async def _override_user():
            return user

        async def _override(db: AsyncSession = Depends(get_db)):
            # As in the real dependency, hand routes a member row that belongs
            # to the request's own session, plus the org's plan.
            row = await db.get(OrganizationMember, member.id) or member
            org = await db.get(Organization, row.org_id)
            return MemberCtx(user, row, org.plan if org else None)

        # Plan and module gates depend on get_current_user directly.
        app.dependency_overrides[get_current_user] = _override_user
        app.dependency_overrides[get_current_member] = _override
        return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")

    yield _build
    app.dependency_overrides.pop(get_current_member, None)
    app.dependency_overrides.pop(get_current_user, None)
