"""Card payments to the companies that use Varuflow are switched off.

Every card payment lands in Varuflow's own Stripe account, and nothing passes it on to the
company that sent the invoice or owns the shop. Keep OPEN False until each company is paid
through its own Stripe account (Stripe Connect).

Not affected: what companies pay Varuflow for their plan. Webhooks, cancellations and
refunds stay on, for payments that were started before this.
"""
from fastapi import HTTPException

OPEN = False
CLOSED_MESSAGE = "Card payments are not available yet."


def require_open() -> None:
    if not OPEN:
        raise HTTPException(status_code=503, detail=CLOSED_MESSAGE)


def link_or_none(url: str | None) -> str | None:
    """A saved payment link may only be shown or sent while card payments are on."""
    return url if OPEN else None
