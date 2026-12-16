from pydantic import BaseModel, ConfigDict, field_validator
from typing import Optional, List
from uuid import UUID
from datetime import datetime, date, time
from app.models.user import UserRole
from app.models.follow_up import FollowUpStatus
from app.models.whatsapp_log import WhatsAppStatus


# ─── Employee Management ────────────────────────────────────────────

class EmployeeCreate(BaseModel):
    name: str
    email: str
    password: str
    branch: Optional[str] = "chennai"
    whatsapp_phone: Optional[str] = None
    role: UserRole = UserRole.user
    is_active: bool = True

    @field_validator("branch")
    @classmethod
    def validate_branch(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return "chennai"
        clean = v.strip().lower()
        if clean not in ["chennai", "hosur", "both"]:
            raise ValueError("Branch must be 'chennai', 'hosur', or 'both'")
        return clean

    @field_validator("email")
    @classmethod
    def validate_identifier(cls, v: str) -> str:
        clean = v.strip().lower()
        if len(clean) < 3:
            raise ValueError("Username or email must be at least 3 characters")
        return clean

    @field_validator("password")
    @classmethod
    def password_strength(cls, v: str) -> str:
        if len(v) < 6:
            raise ValueError("Password must be at least 6 characters")
        return v

    @field_validator("whatsapp_phone")
    @classmethod
    def validate_phone(cls, v: Optional[str]) -> Optional[str]:
        if v is None or v.strip() == "":
            return None
        import re
        cleaned = re.sub(r"[\s\-\(\)]", "", v.strip())
        if not re.match(r"^\+?\d{10,15}$", cleaned):
            raise ValueError("Invalid phone number format. Use E.164 format e.g. +919876543210")
        return cleaned


class EmployeeUpdate(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None
    branch: Optional[str] = None
    whatsapp_phone: Optional[str] = None
    role: Optional[UserRole] = None
    is_active: Optional[bool] = None
    password: Optional[str] = None

    @field_validator("branch")
    @classmethod
    def validate_branch(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        clean = v.strip().lower()
        if clean not in ["chennai", "hosur", "both"]:
            raise ValueError("Branch must be 'chennai', 'hosur', or 'both'")
        return clean

    @field_validator("email")
    @classmethod
    def validate_identifier(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        clean = v.strip().lower()
        if len(clean) < 3:
            raise ValueError("Username or email must be at least 3 characters")
        return clean

    @field_validator("whatsapp_phone")
    @classmethod
    def validate_phone(cls, v: Optional[str]) -> Optional[str]:
        if v is None or v.strip() == "":
            return None
        import re
        cleaned = re.sub(r"[\s\-\(\)]", "", v.strip())
        if not re.match(r"^\+?\d{10,15}$", cleaned):
            raise ValueError("Invalid phone number format. Use E.164 format e.g. +919876543210")
        return cleaned


class ResetPasswordRequest(BaseModel):
    new_password: str

    @field_validator("new_password")
    @classmethod
    def password_strength(cls, v: str) -> str:
        if len(v) < 6:
            raise ValueError("Password must be at least 6 characters")
        return v


class EmployeeOut(BaseModel):
    id: UUID
    name: str
    email: str
    branch: Optional[str] = None
    whatsapp_phone: Optional[str] = None
    role: UserRole
    is_active: bool
    last_active_at: Optional[datetime] = None
    created_at: datetime
    # Performance summary (populated by the endpoint)
    total_clients: int = 0
    total_follow_ups: int = 0
    follow_ups_completed: int = 0
    follow_ups_pending: int = 0
    clients_won: int = 0

    model_config = ConfigDict(from_attributes=True)


# ─── Client Assignment ───────────────────────────────────────────────

class AssignClientRequest(BaseModel):
    employee_id: UUID


# ─── Follow-up Reminders (Admin View) ───────────────────────────────

class AdminFollowUpOut(BaseModel):
    id: UUID
    client_id: UUID
    client_name: str
    client_phone: Optional[str] = None
    branch: Optional[str] = None
    assigned_employee_id: Optional[UUID] = None
    assigned_employee_name: Optional[str] = None
    assigned_employee_whatsapp: Optional[str] = None
    title: str
    follow_up_date: date
    follow_up_time: Optional[time] = None
    notes: Optional[str] = None
    status: FollowUpStatus
    notification_sent: bool = False
    whatsapp_status: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ─── Employee Performance ───────────────────────────────────────────

class EmployeePerformance(BaseModel):
    employee_id: UUID
    employee_name: str
    email: str
    branch: Optional[str] = None
    whatsapp_phone: Optional[str] = None
    total_clients: int = 0
    follow_ups_completed: int = 0
    follow_ups_pending: int = 0
    follow_ups_overdue: int = 0
    clients_won: int = 0
    clients_lost: int = 0


class PerformanceResponse(BaseModel):
    employees: List[EmployeePerformance]
    summary: dict
    branch_comparison: Optional[dict] = None


# ─── WhatsApp Status ─────────────────────────────────────────────────

class WhatsAppConfigStatus(BaseModel):
    enabled: bool
    provider_configured: bool
    message: str


class WhatsAppLogOut(BaseModel):
    id: UUID
    follow_up_id: UUID
    recipient_user_id: UUID
    recipient_phone: Optional[str] = None
    status: WhatsAppStatus
    error_message: Optional[str] = None
    sent_at: Optional[datetime] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
