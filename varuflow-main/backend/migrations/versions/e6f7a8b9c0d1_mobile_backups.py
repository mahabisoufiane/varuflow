"""mobile_backups — cloud backup revisions for the offline phone app

Revision ID: e6f7a8b9c0d1
Revises: d5e6f7a8b9c0
Create Date: 2026-12-23
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "e6f7a8b9c0d1"
down_revision = "d5e6f7a8b9c0"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "mobile_backups",
        sa.Column(
            "org_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("revision", sa.Integer(), autoincrement=False, nullable=False),
        sa.Column("payload", sa.String(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("org_id", "revision"),
    )
    # On a Supabase database every public table is reachable through Supabase's
    # own REST API with the public anon key. RLS without a policy closes that;
    # the backend owns the table, so it is not affected.
    op.execute("ALTER TABLE mobile_backups ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("mobile_backups")
