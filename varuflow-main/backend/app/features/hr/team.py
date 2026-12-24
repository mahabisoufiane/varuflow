"""Team management: list members, invite by email, remove, change role.

Plan-gated member limits
────────────────────────
FREE  → 3 members (including the owner)
PRO   → 20 members

The limit is enforced with a SELECT … FOR UPDATE on the org row so two
simultaneous invites cannot both pass the count check and both insert.
"""
import asyncio
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.middleware.auth import get_current_member, require_mfa_if_enforced
from app.middleware.plan_check import enforce_limit, require_module
from app.features.auth.modules import MemberModule
from app.features.auth.organization import OrgRole, Organization, OrganizationMember
from app.services.audit import log_action
from app.services.plan_access import effective_plan, limit_key
from app.services.plan_limits import PLAN_MODULES, RESOURCE_USERS

router = APIRouter(prefix="/api/team", tags=["team"], dependencies=[Depends(require_module("settings"))])

# ── Helpers ────────────────────────────────────────────────────────────────────

def _require_owner_or_admin(member: OrganizationMember) -> None:
    """Owners AND admins can invite/remove members (per CLAUDE.md spec)."""
    if member.role not in (OrgRole.OWNER, OrgRole.ADMIN):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only owners and admins can manage team members",
        )


def _require_owner(member: OrganizationMember) -> None:
    """Only owners can change roles or remove members."""
    if member.role != OrgRole.OWNER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only owners can perform this action",
        )


# ── Schemas ────────────────────────────────────────────────────────────────────

class MemberOut(BaseModel):
    id:         uuid.UUID
    user_id:    uuid.UUID
    role:       OrgRole
    email:      str | None = None
    created_at: str

    model_config = {"from_attributes": True}


class InviteRequest(BaseModel):
    email: str
    role:  OrgRole = OrgRole.MEMBER
    # The language of the page that the invitation opens.
    locale: str = Field("en", pattern=r"^(sv|en|no|da|ar)$")

    @field_validator("role", mode="before")
    @classmethod
    def upper_role(cls, v):
        return v.upper() if isinstance(v, str) else v

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        if "@" not in v or "." not in v.split("@")[-1]:
            raise ValueError("Invalid email address")
        return v.lower().strip()


class RoleUpdate(BaseModel):
    role: OrgRole


async def _email_of(user_id: uuid.UUID) -> str | None:
    """Supabase keeps the address. Without an answer the list still shows, only without it."""
    if not settings.SUPABASE_URL or not settings.SUPABASE_SERVICE_KEY:
        return None
    import httpx
    key = settings.SUPABASE_SERVICE_KEY
    try:
        async with httpx.AsyncClient(timeout=4) as client:
            res = await client.get(
                f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/admin/users/{user_id}",
                headers={"apikey": key, "Authorization": f"Bearer {key}"},
            )
        return res.json().get("email") if res.status_code == 200 else None
    except (httpx.HTTPError, ValueError, AttributeError):
        return None


# ── Endpoints ──────────────────────────────────────────────────────────────────

@router.get("", response_model=list[MemberOut])
async def list_members(
    ctx: tuple = Depends(get_current_member),
    db:  AsyncSession = Depends(get_db),
):
    _, member = ctx
    result = await db.execute(
        select(OrganizationMember)
        .where(OrganizationMember.org_id == member.org_id)
        .order_by(OrganizationMember.created_at)
    )
    members = result.scalars().all()
    emails = await asyncio.gather(*(_email_of(m.user_id) for m in members[:50]))
    emails = dict(zip((m.user_id for m in members), emails))
    return [
        MemberOut(
            id=m.id,
            user_id=m.user_id,
            email=emails.get(m.user_id),
            role=m.role,
            created_at=m.created_at.isoformat() if m.created_at else "",
        )
        for m in members
    ]


@router.post("/invite", status_code=status.HTTP_201_CREATED)
async def invite_member(
    body: InviteRequest,
    request: Request,
    ctx:  tuple = Depends(require_mfa_if_enforced),
    db:   AsyncSession = Depends(get_db),
):
    """Invite a user by email via Supabase admin API. Creates auth user if needed.

    Enforces plan-based member limits with SELECT … FOR UPDATE so that two
    concurrent invites cannot both pass the count check simultaneously.
    """
    import httpx

    current_user, member = ctx
    _require_owner_or_admin(member)

    # Privilege-escalation guard: admins are allowed to invite MEMBERs and
    # (optionally) other ADMINs, but NOT OWNERs. Without this check an admin
    # could create a new OWNER here, then that OWNER could demote/remove the
    # original owner via PATCH /team/{id}/role — fully compromising the
    # tenant. Role changes on existing members already require OWNER via
    # `_require_owner`, so keep invites aligned with that rule.
    if body.role == OrgRole.OWNER and member.role != OrgRole.OWNER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only an existing owner can invite another owner",
        )

    # ── Enforce plan member limit (race-condition safe) ───────────────────────
    # Lock the org row for the duration of this transaction so a concurrent
    # invite cannot read the same count and both successfully insert.
    org = await db.scalar(
        select(Organization)
        .where(Organization.id == member.org_id)
        .with_for_update()          # row-level lock until commit/rollback
    )
    if not org:
        raise HTTPException(status_code=404, detail="Organization not found")

    current_count = await db.scalar(
        select(func.count())
        .select_from(OrganizationMember)
        .where(OrganizationMember.org_id == member.org_id)
    )
    try:
        enforce_limit(limit_key(org), RESOURCE_USERS, current_count or 0)
    except HTTPException:
        # The team is full, but a new link for somebody who is on it already takes no place.
        ids = (await db.scalars(
            select(OrganizationMember.user_id).where(OrganizationMember.org_id == member.org_id)
        )).all()
        if body.email.lower() not in {(e or "").lower() for e in await asyncio.gather(*map(_email_of, ids[:50]))}:
            raise

    # ── Invite through Supabase: it creates the account and mails the link ────
    # The link opens the page where the person chooses a password. Creating the
    # account directly gave it a random password that nobody ever received.
    supabase_url = settings.SUPABASE_URL.rstrip("/")
    headers = {
        "apikey":        settings.SUPABASE_SERVICE_KEY,
        "Authorization": f"Bearer {settings.SUPABASE_SERVICE_KEY}",
        "Content-Type":  "application/json",
    }

    try:
        async with httpx.AsyncClient(timeout=10) as client:
            invite_res = await client.post(
                f"{supabase_url}/auth/v1/invite",
                headers=headers,
                params={"redirect_to": f"{settings.FRONTEND_URL}/{body.locale}/auth/accept-invite"},
                json={"email": body.email, "data": {"company_name": org.name}},
            )
    except httpx.HTTPError:
        raise HTTPException(status_code=502, detail="The sign-in service did not answer. Nobody was invited.")

    if invite_res.status_code == 422:
        raise HTTPException(
            status_code=409,
            detail="This email address already has a Varuflow account. Use another address for this person.",
        )

    if invite_res.status_code == 429:
        raise HTTPException(status_code=429, detail="Too many invitations just now. Please try again in an hour.")

    if invite_res.status_code not in (200, 201):
        raise HTTPException(status_code=502, detail="The invitation could not be sent. Please try again later.")

    # Supabase returns the user object as JSON. Guard against malformed
    # responses (empty body / auth-service outage / HTML error page) so we
    # return a clean 502 instead of crashing with KeyError or ValueError.
    try:
        body_json = invite_res.json()
        invited_user_id = uuid.UUID(body_json["id"])
    except (ValueError, KeyError, TypeError):
        import logging as _logging
        _logging.getLogger(__name__).error(
            "team invite: unexpected Supabase response",
            extra={"org_id": str(member.org_id), "status": invite_res.status_code},
        )
        raise HTTPException(status_code=502, detail="Auth provider returned an unexpected response")

    # ── Guard: not already a member ───────────────────────────────────────────
    existing = await db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.org_id  == member.org_id,
            OrganizationMember.user_id == invited_user_id,
        )
    )
    if existing:
        # They never opened the first link. Supabase has just mailed a new one.
        return {"status": "invited", "email": body.email}

    # ── Insert (still inside the FOR UPDATE transaction) ─────────────────────
    new_member = OrganizationMember(
        org_id=member.org_id,
        user_id=invited_user_id,
        role=body.role,
    )
    db.add(new_member)
    await db.flush()  # get new_member.id before logging
    # Security-sensitive: record every successful team invite so the owner
    # can later audit who added whom with which role (CLAUDE.md audit rule).
    await log_action(
        db,
        action="team.member_invited",
        org_id=member.org_id,
        actor_user_id=uuid.UUID(str(current_user["user_id"])) if isinstance(current_user["user_id"], str) else current_user["user_id"],
        target_type="organization_member",
        target_id=str(new_member.id),
        request=request,
        extra={"invited_email": body.email, "role": body.role.value},
    )
    await db.commit()
    return {"status": "invited", "email": body.email}


@router.patch("/{member_id}/role", response_model=MemberOut)
async def update_role(
    member_id: uuid.UUID,
    body:      RoleUpdate,
    request:   Request,
    ctx:       tuple = Depends(require_mfa_if_enforced),
    db:        AsyncSession = Depends(get_db),
):
    current_user, caller = ctx
    _require_owner(caller)

    # Lock the org row so two concurrent role changes that each demote an
    # owner can't both pass the owner_count>1 check and leave the org with
    # zero owners (unrecoverable without DB access).
    await db.execute(
        select(Organization.id)
        .where(Organization.id == caller.org_id)
        .with_for_update()
    )

    target = await db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.id     == member_id,
            OrganizationMember.org_id == caller.org_id,
        )
    )
    if not target:
        raise HTTPException(status_code=404, detail="Member not found")
    # JWT claims give user_id as str; target.user_id is uuid.UUID. A
    # str-vs-UUID `==` comparison is always False in Python, which would
    # silently bypass this self-guard and let an owner of a multi-owner
    # org demote themselves directly. Coerce to UUID before comparing.
    caller_uid = current_user["user_id"]
    if isinstance(caller_uid, str):
        try:
            caller_uid = uuid.UUID(caller_uid)
        except ValueError:
            caller_uid = None
    if caller_uid is not None and target.user_id == caller_uid:
        raise HTTPException(status_code=422, detail="Cannot change your own role")

    # Prevent demoting the last remaining owner — would leave the org unable to
    # manage billing, team, or integrations.
    if target.role == OrgRole.OWNER and body.role != OrgRole.OWNER:
        owner_count = await db.scalar(
            select(func.count())
            .select_from(OrganizationMember)
            .where(
                OrganizationMember.org_id == caller.org_id,
                OrganizationMember.role == OrgRole.OWNER,
            )
        )
        if (owner_count or 0) <= 1:
            raise HTTPException(
                status_code=422,
                detail="Cannot demote the last owner. Promote another member to owner first.",
            )

    previous_role = target.role.value if hasattr(target.role, "value") else str(target.role)
    target.role = body.role
    await log_action(
        db,
        action="team.role_changed",
        org_id=caller.org_id,
        actor_user_id=uuid.UUID(str(current_user["user_id"])) if isinstance(current_user["user_id"], str) else current_user["user_id"],
        target_type="organization_member",
        target_id=str(target.id),
        request=request,
        extra={"previous_role": previous_role, "new_role": body.role.value},
    )
    await db.commit()
    await db.refresh(target)
    return MemberOut(
        id=target.id,
        user_id=target.user_id,
        role=target.role,
        created_at=target.created_at.isoformat() if target.created_at else "",
    )


@router.delete("/{member_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_member(
    member_id: uuid.UUID,
    request:   Request,
    ctx:       tuple = Depends(require_mfa_if_enforced),
    db:        AsyncSession = Depends(get_db),
):
    current_user, caller = ctx
    _require_owner(caller)

    # Lock the org row so two concurrent owner removals can't both pass the
    # owner_count>1 check and leave the org with zero owners.
    await db.execute(
        select(Organization.id)
        .where(Organization.id == caller.org_id)
        .with_for_update()
    )

    target = await db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.id     == member_id,
            OrganizationMember.org_id == caller.org_id,
        )
    )
    if not target:
        raise HTTPException(status_code=404, detail="Member not found")
    # See comment in update_role: str-vs-UUID compare is always False.
    caller_uid = current_user["user_id"]
    if isinstance(caller_uid, str):
        try:
            caller_uid = uuid.UUID(caller_uid)
        except ValueError:
            caller_uid = None
    if caller_uid is not None and target.user_id == caller_uid:
        raise HTTPException(status_code=422, detail="Cannot remove yourself")

    # Prevent removing the last remaining owner.
    if target.role == OrgRole.OWNER:
        owner_count = await db.scalar(
            select(func.count())
            .select_from(OrganizationMember)
            .where(
                OrganizationMember.org_id == caller.org_id,
                OrganizationMember.role == OrgRole.OWNER,
            )
        )
        if (owner_count or 0) <= 1:
            raise HTTPException(
                status_code=422,
                detail="Cannot remove the last owner. Promote another member to owner first.",
            )

    removed_role = target.role.value if hasattr(target.role, "value") else str(target.role)
    removed_user_id = str(target.user_id)
    await log_action(
        db,
        action="team.member_removed",
        org_id=caller.org_id,
        actor_user_id=uuid.UUID(str(current_user["user_id"])) if isinstance(current_user["user_id"], str) else current_user["user_id"],
        target_type="organization_member",
        target_id=str(target.id),
        request=request,
        extra={"removed_role": removed_role, "removed_user_id": removed_user_id},
    )
    await db.delete(target)
    await db.commit()


# ── Internal helper ────────────────────────────────────────────────────────────

# ── Module assignment ─────────────────────────────────────────────────────────

class ModuleAssignmentRequest(BaseModel):
    modules: list[str]
    access_mode: str = "RESTRICTED"


@router.get("/{member_id}/modules")
async def get_member_modules(
    member_id: uuid.UUID,
    ctx: tuple = Depends(get_current_member),
    db: AsyncSession = Depends(get_db),
):
    _, caller = ctx
    _require_owner_or_admin(caller)

    target = await db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.id == member_id,
            OrganizationMember.org_id == caller.org_id,
        )
    )
    if not target:
        raise HTTPException(status_code=404, detail="Member not found")

    rows = await db.execute(
        select(MemberModule.module_key).where(MemberModule.member_id == member_id)
    )
    assigned = [r[0] for r in rows.all()]

    org = await db.get(Organization, caller.org_id)
    plan_key = effective_plan(org).value
    plan_modules = PLAN_MODULES.get(plan_key, frozenset())

    return {
        "member_id": str(member_id),
        "access_mode": target.module_access_mode,
        "assigned_modules": assigned,
        "plan_modules": sorted(plan_modules) if "*" not in plan_modules else ["*"],
    }


@router.put("/{member_id}/modules")
async def set_member_modules(
    member_id: uuid.UUID,
    body: ModuleAssignmentRequest,
    request: Request,
    ctx: tuple = Depends(require_mfa_if_enforced),
    db: AsyncSession = Depends(get_db),
):
    current_user, caller = ctx
    _require_owner_or_admin(caller)

    target = await db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.id == member_id,
            OrganizationMember.org_id == caller.org_id,
        )
    )
    if not target:
        raise HTTPException(status_code=404, detail="Member not found")

    if target.role in (OrgRole.OWNER, OrgRole.ADMIN):
        raise HTTPException(
            status_code=422,
            detail="Cannot restrict modules for owners or admins",
        )

    org = await db.get(Organization, caller.org_id)
    plan_key = effective_plan(org).value
    plan_modules = PLAN_MODULES.get(plan_key, frozenset())

    if "*" not in plan_modules:
        invalid = set(body.modules) - plan_modules
        if invalid:
            raise HTTPException(
                status_code=422,
                detail=f"Modules not available on current plan: {sorted(invalid)}",
            )

    target.module_access_mode = body.access_mode

    existing = await db.execute(
        select(MemberModule).where(MemberModule.member_id == member_id)
    )
    for row in existing.scalars().all():
        await db.delete(row)

    caller_uid = current_user["user_id"]
    if isinstance(caller_uid, str):
        caller_uid = uuid.UUID(caller_uid)

    for module_key in body.modules:
        db.add(MemberModule(
            member_id=member_id,
            module_key=module_key,
            granted_by=caller_uid,
        ))

    await log_action(
        db,
        action="team.modules_updated",
        org_id=caller.org_id,
        actor_user_id=caller_uid,
        target_type="organization_member",
        target_id=str(member_id),
        request=request,
        extra={"modules": body.modules, "access_mode": body.access_mode},
    )
    await db.commit()
    return {"status": "updated", "modules": body.modules, "access_mode": body.access_mode}
