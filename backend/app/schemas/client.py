from pydantic import BaseModel, EmailStr, ConfigDict, field_validator
from typing import Optional, List
from uuid import UUID
from datetime import datetime
from app.models.client import Priority
from app.schemas.status import StatusOut


class OtherDocItem(BaseModel):
    name: str
    url: str


class ClientBase(BaseModel):
    name: str
    company_name: Optional[str] = None
    phone: str
    email: Optional[EmailStr] = None
    alternate_phone: Optional[str] = None
    designation: Optional[str] = None
    lead_source: Optional[str] = None
    branch: Optional[str] = None
    priority: Priority = Priority.medium
    is_lead: bool = False
    application_no: Optional[str] = None
    reference_no: Optional[str] = None
    pin_code: Optional[str] = None
    address: Optional[str] = None
    eb_consumer_number: Optional[str] = None
    aadhaar_card: Optional[str] = None
    pan_card: Optional[str] = None
    bank_passbook: Optional[str] = None
    passport_photo: Optional[str] = None
    other_docs: Optional[List[OtherDocItem]] = None
    notes: Optional[str] = None

    @field_validator("email", "alternate_phone", "company_name", "designation", "notes", "pin_code", "address", "eb_consumer_number", "aadhaar_card", "pan_card", "bank_passbook", "passport_photo", "application_no", "reference_no", mode="before")
    @classmethod
    def empty_str_to_none(cls, v):
        if isinstance(v, str) and not v.strip():
            return None
        return v

    @field_validator("lead_source", mode="before")
    @classmethod
    def empty_lead_source_to_none(cls, v):
        if isinstance(v, str) and not v.strip():
            return None
        return v


class ClientCreate(ClientBase):
    current_status_id: Optional[UUID] = None

    @field_validator("phone")
    @classmethod
    def phone_not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Phone number is required")
        return v.strip()

    @field_validator("current_status_id", mode="before")
    @classmethod
    def empty_status_to_none(cls, v):
        if isinstance(v, str) and not v.strip():
            return None
        return v


class ClientUpdate(BaseModel):
    name: Optional[str] = None
    company_name: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[EmailStr] = None
    alternate_phone: Optional[str] = None
    designation: Optional[str] = None
    lead_source: Optional[str] = None
    priority: Optional[Priority] = None
    is_lead: Optional[bool] = None
    application_no: Optional[str] = None
    reference_no: Optional[str] = None
    pin_code: Optional[str] = None
    address: Optional[str] = None
    eb_consumer_number: Optional[str] = None
    aadhaar_card: Optional[str] = None
    pan_card: Optional[str] = None
    bank_passbook: Optional[str] = None
    passport_photo: Optional[str] = None
    other_docs: Optional[List[OtherDocItem]] = None
    notes: Optional[str] = None
    current_status_id: Optional[UUID] = None

    @field_validator("email", "lead_source", "current_status_id", mode="before")
    @classmethod
    def empty_str_to_none(cls, v):
        if isinstance(v, str) and not v.strip():
            return None
        return v


class StatusUpdateRequest(BaseModel):
    status_id: UUID
    notes: Optional[str] = None


class ClientOut(BaseModel):
    id: UUID
    name: str
    company_name: Optional[str] = None
    phone: str
    email: Optional[str] = None
    alternate_phone: Optional[str] = None
    designation: Optional[str] = None
    lead_source: Optional[str] = None
    branch: str = "chennai"
    priority: Priority
    is_lead: bool = False
    lead_source: Optional[str] = None
    application_no: Optional[str] = None
    reference_no: Optional[str] = None
    pin_code: Optional[str] = None
    address: Optional[str] = None
    eb_consumer_number: Optional[str] = None
    aadhaar_card: Optional[str] = None
    pan_card: Optional[str] = None
    bank_passbook: Optional[str] = None
    passport_photo: Optional[str] = None
    other_docs: Optional[List[OtherDocItem]] = None
    notes: Optional[str] = None
    current_status: Optional[StatusOut] = None
    created_by: UUID
    assigned_to: Optional[UUID] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ClientListOut(BaseModel):
    id: UUID
    name: str
    company_name: Optional[str] = None
    phone: str
    email: Optional[str] = None
    branch: str = "chennai"
    priority: Priority
    is_lead: bool = False
    lead_source: Optional[str] = None
    application_no: Optional[str] = None
    reference_no: Optional[str] = None
    current_status: Optional[StatusOut] = None
    created_at: datetime
    updated_at: datetime
    next_follow_up_date: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)
