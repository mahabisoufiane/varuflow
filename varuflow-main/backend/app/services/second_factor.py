"""Step-up check for billing: an owner who enrolled a second factor must present it.

Two mechanisms count as "enrolled":

* Supabase Auth MFA (a *verified* factor on the Supabase user). It is presented
  when the access token carries ``aal = "aal2"``.
* The app's own TOTP (``auth_users.totp_enabled``). The API only accepts
  Supabase tokens, so this one is presented per request in ``X-TOTP-Code``.

Owners with neither pass straight through. This is deliberately separate from
``require_mfa_if_enforced``, which makes enrolment mandatory on paid plans.
"""
from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta

import httpx
import pyotp
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.features.auth.models import AuthUser
from app.services.auth_service import _LOCKOUT_MINUTES, _MAX_FAILED_ATTEMPTS

log = logging.getLogger(__name__)

TOTP_HEADER = "X-TOTP-Code"


class SecondFactorUnavailable(Exception):
    """Supabase could not say whether the user has a factor."""


async def supabase_has_verified_factor(user_id) -> bool:
    """Ask the Supabase Auth admin API whether *user_id* has a verified factor."""
    url, key = settings.SUPABASE_URL.rstrip("/"), settings.SUPABASE_SERVICE_KEY
    if not url or not key:
        # Without these there is no way to ask. Refusing would lock out every
        # owner, including those with no factor, so let them through and say so.
        log.warning("SUPABASE_URL/SUPABASE_SERVICE_KEY unset: Supabase MFA enrolment not checked")
        return False
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            res = await client.get(
                f"{url}/auth/v1/admin/users/{user_id}",
                headers={"apikey": key, "Authorization": f"Bearer {key}"},
            )
        body = res.json()
        if res.status_code == 404 and (
            body.get("error_code") == "user_not_found" or body.get("msg") == "User not found"
        ):
            return False
        if res.status_code != 200 or "id" not in body:
            raise SecondFactorUnavailable(f"HTTP {res.status_code}")
        return any(f.get("status") == "verified" for f in body.get("factors") or [])
    except (httpx.HTTPError, ValueError, AttributeError) as exc:
        raise SecondFactorUnavailable(type(exc).__name__) from exc


def _refuse(code: str, message: str, methods: list[str], http_status: int = 403) -> HTTPException:
    return HTTPException(
        status_code=http_status,
        detail={"code": code, "message": message, "methods": methods},
    )


async def require_enrolled_second_factor(
    current_user: dict, totp_code: str | None, db: AsyncSession
) -> None:
    """Raise unless the caller has no second factor or has presented one."""
    if current_user.get("aal") == "aal2":
        return

    user_id = current_user["user_id"]
    auth_user = await db.get(AuthUser, user_id)
    app_totp = bool(auth_user and auth_user.totp_enabled)

    if app_totp and totp_code:
        await _verify_app_totp(user_id, totp_code, db)
        return

    try:
        supabase = await supabase_has_verified_factor(user_id)
    except SecondFactorUnavailable as exc:
        log.error("billing MFA check unavailable | user_id=%s | %s", user_id, exc)
        if not app_totp:
            # Fail closed: we cannot tell whether this owner enrolled a factor.
            # 502, not 503: the web app reads 503 as maintenance mode.
            raise _refuse(
                "MFA_CHECK_UNAVAILABLE",
                "We could not check your two-factor settings. Please try again shortly.",
                [],
                status.HTTP_502_BAD_GATEWAY,
            )
        supabase = False

    methods = (["supabase"] if supabase else []) + (["app_totp"] if app_totp else [])
    if methods:
        raise _refuse(
            "MFA_REQUIRED",
            "Enter your two-factor code to manage billing.",
            methods,
        )


async def _verify_app_totp(user_id, totp_code: str, db: AsyncSession) -> None:
    # Row lock and the login lockout counter, so the code cannot be brute-forced.
    user = await db.scalar(
        select(AuthUser)
        .where(AuthUser.id == user_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    now = datetime.now(UTC)
    if user.locked_until and user.locked_until.replace(tzinfo=user.locked_until.tzinfo or UTC) > now:
        raise _refuse("MFA_LOCKED", "Too many wrong codes. Try again later.", ["app_totp"], 429)

    if pyotp.TOTP(user.totp_secret).verify(totp_code, valid_window=1):
        user.failed_login_attempts = 0
        user.locked_until = None
        await db.commit()
        return

    user.failed_login_attempts += 1
    if user.failed_login_attempts >= _MAX_FAILED_ATTEMPTS:
        user.locked_until = now + timedelta(minutes=_LOCKOUT_MINUTES)
        log.warning("Account locked (billing TOTP) | user_id=%s", user_id)
    await db.commit()
    raise _refuse("MFA_INVALID_CODE", "That code is not valid.", ["app_totp"])
