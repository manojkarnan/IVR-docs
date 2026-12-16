import uuid
import enum
from sqlalchemy import Column, String, Text, Boolean, Date, Time, Enum as SAEnum, ForeignKey, DateTime, Uuid
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from sqlalchemy.sql.expression import false
from app.db.base import Base


class FollowUpStatus(str, enum.Enum):
    pending = "pending"
    completed = "completed"
    cancelled = "cancelled"
    overdue = "overdue"


class FollowUp(Base):
    __tablename__ = "follow_ups"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    client_id = Column(Uuid(as_uuid=True), ForeignKey("clients.id"), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    follow_up_date = Column(Date, nullable=False, index=True)
    follow_up_time = Column(Time, nullable=True)
    notes = Column(Text, nullable=True)
    status = Column(SAEnum(FollowUpStatus), default=FollowUpStatus.pending, nullable=False, index=True)
    created_by = Column(Uuid(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    branch = Column(String(50), ForeignKey("branches.id"), nullable=True, index=True)
    notification_sent = Column(Boolean, default=False, nullable=False, server_default=false())
    deleted_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    # Relationships
    client = relationship("Client", back_populates="follow_ups")
    creator = relationship("User", back_populates="follow_ups", foreign_keys=[created_by])
    notifications = relationship("Notification", back_populates="follow_up")
