"""Cloud backup for the offline phone app.

Endpoints (ADMIN or OWNER; always the caller's own organization):
  GET /api/mobile-backup           latest revision, or 404 with code NO_BACKUP
  GET /api/mobile-backup?known=N   the same, but without data when N is the latest
  PUT /api/mobile-backup           store a new revision on top of base_revision

Open phones poll with ?known= about three times a minute, so that path reads no
backup data. Neither route writes to the audit log: a row per poll or per sale
would bury the security events, and the revisions are their own history.
"""
from __future__ import annotations

import json
import logging
import uuid
from datetime import datetime, time, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db, scoped_select
from app.features.auth.organization import OrgRole
from app.features.mobile.mobile_backup import MobileBackup
from app.middleware.auth import get_current_member
from app.middleware.plan_check import require_role
from app.middleware.rate_limit import per_org_rate_limit

log = logging.getLogger(__name__)

# The backup is the whole business (customers, invoices, stock), so reading it
# needs the same role as writing it.
router = APIRouter(
    prefix="/api/mobile-backup",
    tags=["mobile_backup"],
    dependencies=[Depends(require_role(OrgRole.ADMIN))],
)

MAX_BODY_BYTES = 8 * 1024 * 1024
KEEP_REVISIONS = 10
KEEP_DAYS = 30

# Each push can write 8 MB. This allows a push a second for the whole business.
_push_limit = per_org_rate_limit("mobile_backup.push", 60, 60)


class BackupIn(BaseModel):
    base_revision: int = Field(ge=0, strict=True)
    data: dict[str, Any]


async def _read_limited(request: Request) -> bytes:
    """Read the body, stopping as soon as it passes MAX_BODY_BYTES."""
    too_large = HTTPException(status_code=413, detail="Backup is larger than 8 MB")
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > MAX_BODY_BYTES:
        raise too_large
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > MAX_BODY_BYTES:
            raise too_large
    return bytes(body)


def _reject_constant(name: str) -> None:
    # Python's parser accepts NaN and Infinity; they are not JSON.
    raise ValueError(f"{name} is not valid JSON")


def _parse(raw: bytes) -> BackupIn:
    try:
        return BackupIn.model_validate(json.loads(raw, parse_constant=_reject_constant))
    except (ValueError, ValidationError, RecursionError):
        raise HTTPException(
            status_code=422,
            detail="Expected {base_revision: integer >= 0, data: object}",
        )


async def _current_revision(db: AsyncSession, org_id: uuid.UUID) -> int:
    return await db.scalar(
        select(func.max(MobileBackup.revision)).where(MobileBackup.org_id == org_id)
    ) or 0


def _expired(org_id: uuid.UUID, newest: int, now: datetime):
    """Delete all but the newest KEEP_REVISIONS and, for each of the previous
    KEEP_DAYS days (UTC), the last revision of that day."""
    today = datetime.combine(now.date(), time.min, tzinfo=timezone.utc)
    last_of_day = (
        select(func.max(MobileBackup.revision))
        .where(
            MobileBackup.org_id == org_id,
            MobileBackup.created_at >= today - timedelta(days=KEEP_DAYS),
        )
        .group_by(func.date(func.timezone("UTC", MobileBackup.created_at)))
    )
    return (
        delete(MobileBackup)
        .where(
            MobileBackup.org_id == org_id,
            MobileBackup.revision <= newest - KEEP_REVISIONS,
            MobileBackup.revision.not_in(last_of_day),
        )
        .execution_options(synchronize_session=False)
    )


def _conflict(revision: int) -> JSONResponse:
    return JSONResponse(
        status_code=409,
        content={"detail": "A newer backup exists", "revision": revision},
    )


@router.get("")
async def get_backup(
    known: int | None = Query(default=None, ge=0),
    ctx: tuple = Depends(get_current_member),
    db: AsyncSession = Depends(get_db),
):
    _, member = ctx
    org_id = member.org_id
    try:
        if known and known == await _current_revision(db, org_id):
            return {"revision": known, "unchanged": True}
        row = await db.scalar(
            scoped_select(MobileBackup, org_id).order_by(MobileBackup.revision.desc()).limit(1)
        )
        if row is None:
            # The code tells this apart from the 404 that get_current_member
            # returns for a user without an organization.
            return JSONResponse(
                status_code=404,
                content={"detail": "No backup stored yet", "code": "NO_BACKUP"},
            )
        return {
            "revision": row.revision,
            "updated_at": row.created_at.isoformat(),
            "data": json.loads(row.payload),
        }
    except HTTPException:
        raise
    except Exception as e:
        log.error("get_backup failed: %s", type(e).__name__, extra={"org_id": str(org_id)})
        raise HTTPException(status_code=500, detail="Internal server error")


@router.put("", dependencies=[Depends(_push_limit)])
async def put_backup(
    request: Request,
    ctx: tuple = Depends(get_current_member),
    db: AsyncSession = Depends(get_db),
):
    _, member = ctx
    # Plain value: a rollback below would expire the ORM object.
    org_id = member.org_id
    body = _parse(await _read_limited(request))
    try:
        current = await _current_revision(db, org_id)
        if body.base_revision != current:
            return _conflict(current)

        row = MobileBackup(
            org_id=org_id,
            revision=current + 1,
            payload=json.dumps(body.data, separators=(",", ":")),
        )
        db.add(row)
        try:
            # A concurrent writer holding the same key makes this wait for its
            # commit and then fail, so exactly one of them wins.
            await db.flush()
        except IntegrityError:
            await db.rollback()
            return _conflict(await _current_revision(db, org_id))

        await db.refresh(row, ["created_at"])
        await db.execute(_expired(org_id, row.revision, datetime.now(timezone.utc)))
        await db.commit()
        return {"revision": row.revision, "updated_at": row.created_at.isoformat()}
    except HTTPException:
        raise
    except Exception as e:
        # Only the type: a database error text can contain the payload.
        log.error("put_backup failed: %s", type(e).__name__, extra={"org_id": str(org_id)})
        raise HTTPException(status_code=500, detail="Internal server error")
