import enum
from sqlalchemy import Column, String, Boolean, DateTime
from sqlalchemy.sql import func
from app.db.base import Base


class BranchSlug(str, enum.Enum):
    chennai = "chennai"
    hosur = "hosur"


class Branch(Base):
    __tablename__ = "branches"

    id = Column(String(50), primary_key=True)  # "chennai", "hosur"
    name = Column(String(100), nullable=False)  # "Chennai", "Hosur"
    code = Column(String(20), nullable=False, unique=True)  # "CHN", "HSR"
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
