"""organizations.plan_tier, payment_details and invoice_email

plan_tier tells Starter from Professional, which share the PRO plan. NULL means Professional,
so nobody who pays today loses anything. payment_details and invoice_email are printed on invoices.
credit_notes.closed_invoice remembers which note settled its invoice.

Revision ID: f7a8b9c0d1e2
Revises: d5e6f7a8b9c0
Create Date: 2026-12-23
"""
from alembic import op

revision = "f7a8b9c0d1e2"
down_revision = "d5e6f7a8b9c0"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE organizations ADD COLUMN IF NOT EXISTS plan_tier VARCHAR(20)")
    op.execute("ALTER TABLE organizations ADD COLUMN IF NOT EXISTS payment_details VARCHAR(255)")
    op.execute("ALTER TABLE organizations ADD COLUMN IF NOT EXISTS invoice_email VARCHAR(255)")
    op.execute("ALTER TABLE credit_notes ADD COLUMN IF NOT EXISTS closed_invoice BOOLEAN NOT NULL DEFAULT false")


def downgrade() -> None:
    op.execute("ALTER TABLE credit_notes DROP COLUMN IF EXISTS closed_invoice")
    op.execute("ALTER TABLE organizations DROP COLUMN IF EXISTS invoice_email")
    op.execute("ALTER TABLE organizations DROP COLUMN IF EXISTS payment_details")
    op.execute("ALTER TABLE organizations DROP COLUMN IF EXISTS plan_tier")
