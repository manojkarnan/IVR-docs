import uuid
import enum
from sqlalchemy import Column, String, Text, Enum as SAEnum, ForeignKey, DateTime, Uuid
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.db.base import Base


class WhatsAppStatus(str, enum.Enum):
    pending = "pending"
    sent = "sent"
    delivered = "delivered"
    failed = "failed"
    skipped = "skipped"  # e.g. no provider configured


class WhatsAppLog(Base):
    __tablename__ = "whatsapp_logs"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    follow_up_id = Column(Uuid(as_uuid=True), ForeignKey("follow_ups.id"), nullable=False, index=True)
    recipient_user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True)
    recipient_phone = Column(String(30), nullable=True)
    message_body = Column(Text, nullable=False)
    status = Column(SAEnum(WhatsAppStatus), default=WhatsAppStatus.pending, nullable=False)
    provider_message_id = Column(String(255), nullable=True)
    error_message = Column(Text, nullable=True)
    sent_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    # Relationships
    follow_up = relationship("FollowUp")
    recipient = relationship("User")
