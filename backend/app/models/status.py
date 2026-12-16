import uuid
from sqlalchemy import Column, String, Boolean, Integer, Uuid
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from sqlalchemy import DateTime
from app.db.base import Base


class Status(Base):
    __tablename__ = "statuses"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(100), unique=True, nullable=False)
    slug = Column(String(100), unique=True, nullable=False, index=True)
    color = Column(String(20), nullable=False, default="#6B7280")
    order_index = Column(Integer, nullable=False, default=0)
    category = Column(String(50), nullable=False, default="client")  # "client" or "lead"
    is_system = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    # Relationships
    clients = relationship("Client", back_populates="current_status", foreign_keys="Client.current_status_id")
    status_history_from = relationship("StatusHistory", back_populates="from_status", foreign_keys="StatusHistory.from_status_id")
    status_history_to = relationship("StatusHistory", back_populates="to_status", foreign_keys="StatusHistory.to_status_id")
