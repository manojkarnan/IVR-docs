import uuid
from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, UniqueConstraint, Uuid
from sqlalchemy.sql import func
from app.db.base import Base


class SectionCredential(Base):
    """Stores bcrypt-hashed 6-digit PIN credentials for protected portal sections."""

    __tablename__ = "section_credentials"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    section = Column(String(32), unique=True, nullable=False, index=True)
    pin_hash = Column(String(255), nullable=False)
    token_version = Column(Integer, default=1, nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)


class SectionPinAttempt(Base):
    """Tracks rate limiting and temporary lockout state per section + client IP."""

    __tablename__ = "section_pin_attempts"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    section = Column(String(48), nullable=False, index=True)
    client_ip = Column(String(64), nullable=False, index=True)
    failed_attempts = Column(Integer, default=0, nullable=False)
    window_count = Column(Integer, default=0, nullable=False)
    window_started_at = Column(DateTime(timezone=True), nullable=True)
    locked_until = Column(DateTime(timezone=True), nullable=True)
    last_attempt_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    __table_args__ = (
        UniqueConstraint("section", "client_ip", name="uq_section_pin_attempt_ip"),
    )


class SectionPinAuditLog(Base):
    """Audit trail recording which administrator changed which module's PIN and when."""

    __tablename__ = "section_pin_audit_logs"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    section = Column(String(32), nullable=False, index=True)
    admin_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    admin_name = Column(String(150), nullable=False)
    admin_email = Column(String(255), nullable=False)
    client_ip = Column(String(64), nullable=True)
    action = Column(String(64), default="pin_changed", nullable=False)
    changed_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False, index=True)
