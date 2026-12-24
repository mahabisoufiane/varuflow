"""credit_notes.invoice_was_open: can voiding the note open its invoice again?

Revision ID: a8b9c0d1e2f4
Revises: f7a8b9c0d1e2
Create Date: 2026-12-24
"""
from alembic import op

revision = "a8b9c0d1e2f4"
down_revision = "f7a8b9c0d1e2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE credit_notes ADD COLUMN IF NOT EXISTS invoice_was_open BOOLEAN NOT NULL DEFAULT true")


def downgrade() -> None:
    op.execute("ALTER TABLE credit_notes DROP COLUMN IF EXISTS invoice_was_open")
