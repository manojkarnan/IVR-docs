from datetime import datetime
from typing import List, Literal, Optional
from uuid import UUID
from pydantic import BaseModel, Field


SectionName = Literal["material_spec", "petty_cash"]
CheckSectionName = Literal["material_spec", "petty_cash", "payroll"]


class PayrollLoginRequest(BaseModel):
    user_id: str = Field(..., min_length=1, max_length=120)
    password: str = Field(..., min_length=1, max_length=200)


class PayrollLoginResponse(BaseModel):
    unlocked: bool
    label: str
    redirect_to: str


class PayrollPasswordChangeRequest(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=200)
    new_username: str = Field(..., min_length=3, max_length=120)
    new_password: str = Field(..., min_length=6, max_length=200)


class SectionPinVerifyRequest(BaseModel):
    section: SectionName
    pin: str = Field(..., min_length=6, max_length=6, description="6-digit numeric PIN")


class SectionPinVerifyResponse(BaseModel):
    unlocked: bool
    section: SectionName
    redirect_to: str


class SectionAccessCheckResponse(BaseModel):
    authorized: bool
    section: CheckSectionName


class SectionPinUpdateRequest(BaseModel):
    section: SectionName
    new_pin: str = Field(..., pattern=r"^\d{6}$", description="New 6-digit numeric PIN")


class SectionPinUpdateResponse(BaseModel):
    updated: bool
    section: SectionName
    message: str


class SectionPinChangeRequest(BaseModel):
    section: SectionName
    current_pin: str = Field(..., min_length=6, max_length=6, description="Current 6-digit numeric PIN")
    new_pin: str = Field(..., min_length=6, max_length=6, description="New 6-digit numeric PIN")
    confirm_new_pin: str = Field(..., min_length=6, max_length=6, description="Confirm new 6-digit PIN")


class SectionModulePinResetRequest(BaseModel):
    section: SectionName
    new_pin: str = Field(..., min_length=6, max_length=6, description="New 6-digit numeric PIN")
    confirm_new_pin: str = Field(..., min_length=6, max_length=6, description="Confirm new 6-digit PIN")


class SectionPinChangeResponse(BaseModel):
    updated: bool
    section: SectionName
    module_label: str
    updated_at: datetime
    message: str


class SectionModuleSummaryOut(BaseModel):
    section: SectionName
    module_label: str
    route_path: str
    description: str
    is_configured: bool
    last_updated_at: Optional[datetime] = None
    last_changed_by: Optional[str] = None


class SectionPinAuditLogOut(BaseModel):
    id: UUID
    section: SectionName
    module_label: str
    admin_name: str
    admin_email: str
    client_ip: Optional[str] = None
    action: str
    changed_at: datetime


class SecuritySettingsOverviewResponse(BaseModel):
    modules: List[SectionModuleSummaryOut]
    audit_logs: List[SectionPinAuditLogOut]


class SectionLogoutRequest(BaseModel):
    section: Optional[SectionName] = None
