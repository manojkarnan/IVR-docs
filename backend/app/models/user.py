import uuid
from sqlalchemy import Column, String, Boolean, Text, Enum as SAEnum, Uuid, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from sqlalchemy import DateTime
import enum
from app.db.base import Base


class UserRole(str, enum.Enum):
    admin = "admin"
    manager = "manager"
    user = "user"
    viewer = "viewer"


class User(Base):
    __tablename__ = "users"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(255), nullable=False)
    email = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(Text, nullable=False)
    role = Column(SAEnum(UserRole), default=UserRole.user, nullable=False)
    branch = Column(String(50), ForeignKey("branches.id"), nullable=True, index=True)  # "chennai", "hosur", or None for SuperAdmin
    whatsapp_phone = Column(String(30), nullable=True)
    avatar_url = Column(Text, nullable=True)
    last_active_at = Column(DateTime(timezone=True), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    refresh_token_hash = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    # Relationships
    branch_rel = relationship("Branch", foreign_keys=[branch])
    clients = relationship("Client", back_populates="creator", foreign_keys="Client.created_by")
    follow_ups = relationship("FollowUp", back_populates="creator", foreign_keys="FollowUp.created_by")
    notifications = relationship("Notification", back_populates="user")
