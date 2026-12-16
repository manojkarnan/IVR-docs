import uuid
import enum
from sqlalchemy import Column, String, Text, Enum as SAEnum, ForeignKey, DateTime, Uuid, JSON
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.db.base import Base


class ActivityType(str, enum.Enum):
    note = "note"
    call = "call"
    email = "email"
    status_change = "status_change"
    follow_up_created = "follow_up_created"
    follow_up_completed = "follow_up_completed"
    follow_up_cancelled = "follow_up_cancelled"
    client_created = "client_created"
    client_updated = "client_updated"


class Activity(Base):
    __tablename__ = "activities"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    client_id = Column(Uuid(as_uuid=True), ForeignKey("clients.id"), nullable=False, index=True)
    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id"), nullable=True)
    type = Column(SAEnum(ActivityType), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    metadata_ = Column("metadata", JSON, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False, index=True)

    # Relationships
    client = relationship("Client", back_populates="activities")
    user = relationship("User")
