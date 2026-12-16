import uuid
import enum
from sqlalchemy import Column, String, Text, Enum as SAEnum, ForeignKey, DateTime, Uuid, Boolean, JSON
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from sqlalchemy.sql.expression import false
from app.db.base import Base


class LeadSource(str, enum.Enum):
    referral = "referral"
    website = "website"
    social = "social"
    cold_call = "cold_call"
    email = "email"
    exhibition = "exhibition"
    other = "other"


class Priority(str, enum.Enum):
    low = "low"
    medium = "medium"
    high = "high"
    urgent = "urgent"


class Client(Base):
    __tablename__ = "clients"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(255), nullable=False, index=True)
    company_name = Column(String(255), nullable=True, index=True)
    phone = Column(String(30), nullable=False, index=True)
    email = Column(String(255), nullable=True, index=True)
    alternate_phone = Column(String(30), nullable=True)
    designation = Column(String(255), nullable=True)
    lead_source = Column(String(255), nullable=True)
    branch = Column(String(50), ForeignKey("branches.id"), nullable=False, default="chennai", index=True)
    current_status_id = Column(Uuid(as_uuid=True), ForeignKey("statuses.id"), nullable=True, index=True)
    priority = Column(SAEnum(Priority), default=Priority.medium, nullable=False, index=True)
    is_lead = Column(Boolean, default=False, nullable=False, server_default=false(), index=True)
    application_no = Column(String(100), nullable=True, index=True)
    reference_no = Column(String(100), nullable=True, index=True)
    pin_code = Column(String(20), nullable=True)
    address = Column(Text, nullable=True)
    eb_consumer_number = Column(String(50), nullable=True)
    aadhaar_card = Column(Text, nullable=True)
    pan_card = Column(Text, nullable=True)
    bank_passbook = Column(Text, nullable=True)
    passport_photo = Column(Text, nullable=True)
    other_docs = Column(JSON, nullable=True)
    notes = Column(Text, nullable=True)
    created_by = Column(Uuid(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True)
    assigned_to = Column(Uuid(as_uuid=True), ForeignKey("users.id"), nullable=True, index=True)
    deleted_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    # Relationships
    branch_rel = relationship("Branch", foreign_keys=[branch])
    current_status = relationship("Status", back_populates="clients", foreign_keys=[current_status_id])
    creator = relationship("User", back_populates="clients", foreign_keys=[created_by])
    assigned_employee = relationship("User", foreign_keys=[assigned_to])
    follow_ups = relationship("FollowUp", back_populates="client", cascade="all, delete-orphan")
    activities = relationship("Activity", back_populates="client", cascade="all, delete-orphan")
    status_history = relationship("StatusHistory", back_populates="client", cascade="all, delete-orphan")
    notifications = relationship("Notification", back_populates="client")
