import uuid
from sqlalchemy import Column, Text, ForeignKey, DateTime, Uuid
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.db.base import Base


class StatusHistory(Base):
    __tablename__ = "status_history"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    client_id = Column(Uuid(as_uuid=True), ForeignKey("clients.id"), nullable=False, index=True)
    from_status_id = Column(Uuid(as_uuid=True), ForeignKey("statuses.id"), nullable=True)
    to_status_id = Column(Uuid(as_uuid=True), ForeignKey("statuses.id"), nullable=False)
    changed_by = Column(Uuid(as_uuid=True), ForeignKey("users.id"), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False, index=True)

    # Relationships
    client = relationship("Client", back_populates="status_history")
    from_status = relationship("Status", back_populates="status_history_from", foreign_keys=[from_status_id])
    to_status = relationship("Status", back_populates="status_history_to", foreign_keys=[to_status_id])
    changed_by_user = relationship("User")
