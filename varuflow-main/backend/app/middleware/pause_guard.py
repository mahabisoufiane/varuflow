"""Per-org subscription-pause write guard (Item 50).

When an org has ``is_paused=True`` on the ``organizations`` row, all
non-GET / non-HEAD / non-OPTIONS requests from members of that org
are rejected with HTTP 423 (Locked). A whitelist keeps the billing
resume endpoint reachable so the owner can always lift the pause,
plus a handful of observability paths that don't touch tenant data.

Differs from :mod:`app.middleware.readonly` — that module is a
global (app-wide) kill switch toggled from Railway Variables. This
one is a per-tenant state derived from the subscription flow.

The middleware resolves the authenticated org by calling the shared
auth helper; unauthenticated requests pass through (auth is
enforced at the endpoint level via ``get_current_member`` / friends).
"""
from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response


log = logging.getLogger(__name__)

_SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}

# Paths that stay writable even when the org is paused. Keep short —
# every entry is a potential footgun.
_WHITELIST_PREFIXES = (
    # Owner must always be able to resume, regardless of state.
    "/api/billing/resume",
    # Let the UI poll status without hitting a 423.
    "/api/billing/pause/status",
    "/api/billing/pause/history",
    # The owner can still open the payment pages and write to support.
    "/api/billing/portal",
    "/api/support",
    # Stripe webhook is signed + idempotent — never block.
    "/api/billing/webhook",
    "/api/invoicing/webhooks",
    # Health / auth flows — keep login + OAuth alive so the owner
    # can actually sign in and resume.
    "/api/health",
    "/api/auth",
    # GDPR erasure must remain available during a pause per
    # Article 17 (right to erasure).
    "/api/gdpr",
)


def _is_write(method: str) -> bool:
    return method.upper() not in _SAFE_METHODS


def _is_whitelisted(path: str) -> bool:
    return any(path.startswith(p) for p in _WHITELIST_PREFIXES)


class PauseWriteGuardMiddleware(BaseHTTPMiddleware):
    """Block mutating requests when the caller's org is paused.

    Kept intentionally thin: one DB roundtrip per write, short-
    circuited for safe methods and whitelisted paths. Read traffic
    pays nothing.
    """

    async def dispatch(self, request: Request, call_next) -> Response:
        if not _is_write(request.method):
            return await call_next(request)
        if _is_whitelisted(request.url.path):
            return await call_next(request)

        # Extract the authenticated user from the bearer token. We
        # cannot call the FastAPI dependency tree from middleware, so
        # we inspect the header directly and do a cheap DB lookup.
        auth_header = request.headers.get("authorization") or ""
        if not auth_header.lower().startswith("bearer "):
            # Unauthenticated — let the endpoint's auth dep fire a 401.
            return await call_next(request)

        # Lazy import to keep startup cycles clean.
        try:
            from app.database import async_session
            from app.middleware.auth import _decode_token
            from app.features.auth.organization import Organization, OrganizationMember
            from sqlalchemy import select
        except Exception:
            # If the app is mid-boot or the auth helper isn't
            # importable, fail open — the endpoint-level guards will
            # still enforce auth.
            return await call_next(request)

        token = auth_header.split(" ", 1)[1].strip()
        try:
            payload = _decode_token(token)
        except Exception:
            return await call_next(request)

        user_id = payload.get("sub")
        if not user_id:
            return await call_next(request)

        # Only the question is asked in here. The request itself runs once, after the
        # connection is given back: an error in it must never make it run again.
        paused = False
        try:
            async with async_session() as db:
                # The same choice as get_current_member: the branch in the header
                # when the user belongs to it, else the earliest-joined one.
                mine = select(OrganizationMember).where(
                    OrganizationMember.user_id == uuid.UUID(str(user_id))
                )
                member = None
                branch = request.headers.get("X-Branch-Org-Id")
                if branch:
                    try:
                        member = await db.scalar(
                            mine.where(OrganizationMember.org_id == uuid.UUID(branch)).limit(1)
                        )
                    except ValueError:
                        pass
                if member is None:
                    member = await db.scalar(
                        mine.order_by(
                            OrganizationMember.created_at.asc(), OrganizationMember.id.asc()
                        ).limit(1)
                    )
                org = await db.get(Organization, member.org_id) if member else None
                # Stripe charges again from pause_ends_at, so the block ends then too,
                # not when the daily job gets to it.
                paused = bool(
                    org is not None and org.is_paused
                    and (org.pause_ends_at is None or org.pause_ends_at > datetime.now(timezone.utc))
                )
        except Exception:
            # A database hiccup must not block writing for everyone.
            log.exception("pause guard could not read the organisation")
        if not paused:
            return await call_next(request)

        return JSONResponse(
            status_code=423,
            content={
                "detail": (
                    "This organization's subscription is paused. "
                    "Resume billing to continue making changes."
                ),
                "code": "SUBSCRIPTION_PAUSED",
            },
        )
