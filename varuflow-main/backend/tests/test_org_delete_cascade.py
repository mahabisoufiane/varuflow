"""Deleting an organization through the ORM removes its members."""
from __future__ import annotations

import uuid

import pytest
from sqlalchemy import func, select

from app.features.auth.organization import Organization, OrganizationMember, OrgRole


@pytest.mark.asyncio
@pytest.mark.parametrize("load_members", [False, True])
async def test_deleting_org_removes_its_members(db_session, load_members):
    org = Organization(id=uuid.uuid4(), name="Cascade AB")
    member = OrganizationMember(org_id=org.id, user_id=uuid.uuid4(), role=OrgRole.OWNER)
    db_session.add_all([org, member])
    await db_session.commit()
    if load_members:
        await db_session.refresh(org, ["members"])

    await db_session.delete(org)
    await db_session.commit()

    left = await db_session.scalar(
        select(func.count())
        .select_from(OrganizationMember)
        .where(OrganizationMember.org_id == org.id)
    )
    assert left == 0
