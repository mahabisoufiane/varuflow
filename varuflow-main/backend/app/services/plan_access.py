"""What an organisation may use right now: its paid plan, or its free trial.

Pure functions, no database. ``Organization.plan`` says what is paid for. During the
14-day trial nothing is paid yet, so it stays FREE while the trial opens the PRO functions.
Every plan check must go through here, never through ``org.plan`` alone.
"""
from __future__ import annotations

from datetime import datetime

from app.features.auth.organization import OrgPlan
from app.services.trial_service import is_trial_active

TIER_STARTER = "starter"
TIER_PROFESSIONAL = "professional"

# The columns these functions read, for queries that do not load the whole organisation.
PLAN_COLUMNS = ("plan", "plan_tier", "trial_started_at", "trial_ends_at", "trial_converted_at")


def effective_plan(org, now: datetime | None = None) -> OrgPlan:
    """The plan to judge access by: PRO while the trial runs, else what is paid for."""
    if org.plan == OrgPlan.FREE and is_trial_active(org, now):
        return OrgPlan.PRO
    return org.plan


def limit_key(org, now: datetime | None = None) -> str:
    """The key in PLAN_LIMITS and PLAN_FEATURES. Starter and Professional are both PRO in the database."""
    if org.plan == OrgPlan.PRO and getattr(org, "plan_tier", None) == TIER_STARTER:
        return "STARTER"
    plan = effective_plan(org, now)
    return plan.value if hasattr(plan, "value") else str(plan)
