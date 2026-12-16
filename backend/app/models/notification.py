import uuid
import enum
from sqlalchemy import Column, String, Text, Boolean, Enum as SAEnum, ForeignKey, DateTime, Uuid
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.db.base import Base


class NotificationType(str, enum.Enum):
    follow_up_due = "follow_up_due"
    follow_up_overdue = "follow_up_overdue"
    follow_up_approaching = "follow_up_approaching"
    status_update = "status_update"
    system = "system"


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True)
    type = Column(SAEnum(NotificationType), nullable=False)
    title = Column(String(255), nullable=False)
    body = Column(Text, nullable=True)
    client_id = Column(Uuid(as_uuid=True), ForeignKey("clients.id"), nullable=True, index=True)
    follow_up_id = Column(Uuid(as_uuid=True), ForeignKey("follow_ups.id"), nullable=True)
    is_read = Column(Boolean, default=False, nullable=False, index=True)
    read_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False, index=True)

    # Relationships
    user = relationship("User", back_populates="notifications")
    client = relationship("Client", back_populates="notifications")
    follow_up = relationship("FollowUp", back_populates="notifications")
