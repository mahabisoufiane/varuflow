"""GCC Payment Rails
Supports: mada (Saudi), KNET (Kuwait), Benefit (Bahrain), Fawry (Egypt)

These are provider stubs with the correct API response shapes.
Each provider requires a merchant account + API credentials.
Webhook endpoints are auth-free and verify provider identity via payload structure.

Endpoints:
  GET  /api/mena/payments/providers
  POST /api/mena/payments/initiate
  POST /api/mena/payments/webhook/{provider}
  GET  /api/mena/payments/sessions
  GET  /api/mena/payments/sessions/{session_id}
"""
from __future__ import annotations

import logging
import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.middleware.auth import get_current_member
from app.middleware.plan_check import require_module
from .gcc_payments_models import GccPaymentSession

router = APIRouter(prefix="/api/mena/payments", tags=["mena_payments"], dependencies=[Depends(require_module("invoicing"))])
log = logging.getLogger(__name__)

PROVIDERS = {
    "mada": {
        "name": "mada",
        "display_name": "mada (Saudi Payments Network)",
        "country": "SA",
        "currency": "SAR",
        "docs": "https://mada.com.sa",
        "configured": False,
    },
    "knet": {
        "name": "knet",
        "display_name": "KNET (Kuwait)",
        "country": "KW",
        "currency": "KWD",
        "docs": "https://www.knet.com.kw",
        "configured": False,
    },
    "benefit": {
        "name": "benefit",
        "display_name": "Benefit (Bahrain)",
        "country": "BH",
        "currency": "BHD",
        "docs": "https://www.benefit.bh",
        "configured": False,
    },
    "fawry": {
        "name": "fawry",
        "display_name": "Fawry (Egypt)",
        "country": "EG",
        "currency": "EGP",
        "docs": "https://developer.fawrystaging.com",
        "configured": False,
    },
}


def _org(ctx: tuple) -> uuid.UUID:
    _, member = ctx
    return member.org_id


def _not_available() -> HTTPException:
    """No contract or signature check exists for these providers yet. Saying so beats a fake checkout."""
    return HTTPException(
        status_code=501,
        detail={"code": "NOT_AVAILABLE", "message": "This payment method is not available yet."},
    )


# ── Schemas ───────────────────────────────────────────────────────────────────

class InitiateIn(BaseModel):
    invoice_id: str
    provider: str
    currency: str = "SAR"

class InitiateOut(BaseModel):
    session_id: str
    checkout_url: str
    provider: str
    amount: str
    currency: str
    status: str

class SessionOut(BaseModel):
    id: str
    invoice_id: str
    provider: str
    provider_session_id: Optional[str]
    amount: str
    currency: str
    status: str
    created_at: str

class SessionsOut(BaseModel):
    sessions: list[SessionOut]
    total: int


def _sess_out(s: GccPaymentSession) -> SessionOut:
    return SessionOut(
        id=str(s.id),
        invoice_id=str(s.invoice_id),
        provider=s.provider,
        provider_session_id=s.provider_session_id,
        amount=str(s.amount),
        currency=s.currency,
        status=s.status,
        created_at=s.created_at.isoformat(),
    )


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.get("/providers")
async def get_providers(ctx: tuple = Depends(get_current_member)):
    return {"providers": list(PROVIDERS.values())}


@router.post("/initiate", response_model=InitiateOut)
async def initiate_payment(
    body: InitiateIn,
    ctx: tuple = Depends(get_current_member),
    db: AsyncSession = Depends(get_db),
):
    """Not connected to any provider yet."""
    raise _not_available()


@router.post("/webhook/{provider}", status_code=200)
async def payment_webhook(
    provider: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Refused until a provider is connected: its signature must be checked against a stored secret here."""
    log.warning("payment webhook refused: provider=%s is not connected", provider)
    raise _not_available()


@router.get("/sessions", response_model=SessionsOut)
async def list_sessions(
    invoice_id: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    ctx: tuple = Depends(get_current_member),
    db: AsyncSession = Depends(get_db),
):
    org_id = _org(ctx)
    try:
        q = select(GccPaymentSession).where(GccPaymentSession.org_id == org_id)
        if invoice_id:
            q = q.where(GccPaymentSession.invoice_id == uuid.UUID(invoice_id))
        if status:
            q = q.where(GccPaymentSession.status == status)
        count_row = await db.execute(
            select(func.count(GccPaymentSession.id)).where(
                GccPaymentSession.org_id == org_id
            )
        )
        total = count_row.scalar_one() or 0
        rows = await db.execute(q.order_by(GccPaymentSession.created_at.desc()).limit(limit).offset((page - 1) * limit))
        return SessionsOut(sessions=[_sess_out(s) for s in rows.scalars()], total=total)
    except HTTPException:
        raise
    except Exception as e:
        log.error("gcc_sessions_list failed: %s", str(e), extra={"org_id": str(org_id)})
        raise HTTPException(status_code=500, detail="Internal server error")


@router.get("/sessions/{session_id}", response_model=SessionOut)
async def get_session(
    session_id: uuid.UUID,
    ctx: tuple = Depends(get_current_member),
    db: AsyncSession = Depends(get_db),
):
    org_id = _org(ctx)
    try:
        row = await db.execute(
            select(GccPaymentSession).where(
                GccPaymentSession.id == session_id,
                GccPaymentSession.org_id == org_id,
            )
        )
        sess = row.scalar_one_or_none()
        if not sess:
            raise HTTPException(status_code=404, detail="Payment session not found")
        return _sess_out(sess)
    except HTTPException:
        raise
    except Exception as e:
        log.error("gcc_session_get failed: %s", str(e), extra={"org_id": str(org_id)})
        raise HTTPException(status_code=500, detail="Internal server error")
