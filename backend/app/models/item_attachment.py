"""ItemAttachment model — PDF-Anhänge eines Inventarobjekts (Rechnung, Anleitung …)."""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class ItemAttachment(Base):
    __tablename__ = "item_attachments"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("items.id", ondelete="CASCADE"), index=True
    )
    # Dateiname relativ zu uploads_dir (z.B. "<item_id>/<uuid>.pdf").
    file_path: Mapped[str] = mapped_column(String(500), nullable=False)
    # Ursprünglicher Dateiname, nur für Anzeige/Download.
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    item: Mapped["Item"] = relationship(back_populates="attachments")  # noqa: F821
