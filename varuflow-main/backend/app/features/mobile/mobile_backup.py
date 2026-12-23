import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.services.encryption import EncryptedString


class MobileBackup(Base):
    """One stored revision of the offline phone app's data for an organization.

    The primary key (org_id, revision) is also the concurrency control: two
    writers that start from the same revision try to insert the same key and
    only one of them can succeed.
    """
    __tablename__ = "mobile_backups"

    org_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), primary_key=True
    )
    revision: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    # JSON text. It holds customer names, emails and addresses, so it gets the
    # same at-rest encryption as customers.email (PII_ENCRYPTION_KEY).
    payload: Mapped[str] = mapped_column(EncryptedString(), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
