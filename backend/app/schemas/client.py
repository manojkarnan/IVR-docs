from datetime import datetime
import re
from typing import List, Literal, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.models.client import Priority
from app.schemas.status import StatusOut


INDIAN_MOBILE_RE = re.compile(r"^[6-9]\d{9}$")
PIN_CODE_RE = re.compile(r"^\d{6}$")
SAFE_RASTER_DATA_URL_RE = re.compile(
    r"^data:image/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$",
    re.IGNORECASE,
)
MAX_DATA_URL_LEN = 350_000


def normalize_indian_phone(raw: str) -> str:
    """Normalize an Indian 10-digit mobile number (with optional 0, 91, or +91) to +91XXXXXXXXXX."""
    cleaned = re.sub(r"[\s\-().]+", "", (raw or "").strip())
    if cleaned.startswith("+"):
        digits = cleaned[1:]
        if len(digits) == 12 and digits.startswith("91"):
            national = digits[2:]
        else:
            national = ""
    elif len(cleaned) == 12 and cleaned.startswith("91"):
        national = cleaned[2:]
    elif len(cleaned) == 11 and cleaned.startswith("0"):
        national = cleaned[1:]
    else:
        national = cleaned

    if not INDIAN_MOBILE_RE.match(national):
        raise ValueError("Enter a valid 10-digit Indian mobile number (+91)")
    return f"+91{national}"


def _clean_optional_str(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    if isinstance(value, str):
        trimmed = value.strip()
        return trimmed if trimmed else None
    return value


def _validate_safe_image_data_url(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    trimmed = value.strip()
    if not trimmed:
        return None
    if len(trimmed) > MAX_DATA_URL_LEN:
        raise ValueError("Uploaded document image exceeds maximum allowed size")
    if not SAFE_RASTER_DATA_URL_RE.match(trimmed):
        raise ValueError("Only base64 JPEG, PNG, or WebP document images are allowed")
    return trimmed


class OtherDocItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(..., min_length=1, max_length=150)
    url: str = Field(..., min_length=1, max_length=MAX_DATA_URL_LEN)

    @field_validator("name", mode="before")
    @classmethod
    def trim_name(cls, v: str) -> str:
        return (v or "").strip()

    @field_validator("url")
    @classmethod
    def safe_url(cls, v: str) -> str:
        validated = _validate_safe_image_data_url(v)
        if not validated:
            raise ValueError("Invalid document data URL")
        return validated


class OtherDocOut(BaseModel):
    name: str
    url: str
    model_config = ConfigDict(from_attributes=True)


class ClientBase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(..., min_length=1, max_length=120)
    company_name: Optional[str] = Field(None, max_length=120)
    phone: str = Field(..., min_length=10, max_length=20)
    email: Optional[EmailStr] = Field(None, max_length=254)
    alternate_phone: Optional[str] = Field(None, max_length=20)
    designation: Optional[str] = Field(None, max_length=120)
    lead_source: Optional[str] = Field(None, max_length=100)
    branch: Optional[Literal["chennai", "hosur"]] = None
    priority: Priority = Priority.medium
    is_lead: bool = False
    application_no: Optional[str] = Field(None, max_length=100)
    reference_no: Optional[str] = Field(None, max_length=100)
    pin_code: Optional[str] = Field(None, max_length=10)
    address: Optional[str] = Field(None, max_length=1000)
    eb_consumer_number: Optional[str] = Field(None, max_length=50)
    aadhaar_card: Optional[str] = None
    pan_card: Optional[str] = None
    bank_passbook: Optional[str] = None
    passport_photo: Optional[str] = None
    other_docs: Optional[List[OtherDocItem]] = Field(None, max_length=10)
    notes: Optional[str] = Field(None, max_length=5000)

    @field_validator(
        "email",
        "alternate_phone",
        "company_name",
        "designation",
        "lead_source",
        "notes",
        "pin_code",
        "address",
        "eb_consumer_number",
        "aadhaar_card",
        "pan_card",
        "bank_passbook",
        "passport_photo",
        "application_no",
        "reference_no",
        mode="before",
    )
    @classmethod
    def empty_str_to_none(cls, v):
        if isinstance(v, str):
            return _clean_optional_str(v)
        return v

    @field_validator("name", mode="before")
    @classmethod
    def normalize_name(cls, v: str) -> str:
        if not isinstance(v, str):
            raise ValueError("Client name is required")
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Client or Lead name is required")
        return cleaned

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, v):
        if isinstance(v, str):
            cleaned = v.strip().lower()
            return cleaned if cleaned else None
        return v

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, v: str) -> str:
        return normalize_indian_phone(v)

    @field_validator("alternate_phone")
    @classmethod
    def validate_alt_phone(cls, v: Optional[str]) -> Optional[str]:
        if not v:
            return None
        return normalize_indian_phone(v)

    @field_validator("pin_code")
    @classmethod
    def validate_pin_code(cls, v: Optional[str]) -> Optional[str]:
        if not v:
            return None
        if not PIN_CODE_RE.match(v):
            raise ValueError("PIN code must be 6 digits")
        return v

    @field_validator("aadhaar_card", "pan_card", "bank_passbook", "passport_photo")
    @classmethod
    def validate_doc_images(cls, v: Optional[str]) -> Optional[str]:
        return _validate_safe_image_data_url(v)


class ClientCreate(ClientBase):
    current_status_id: Optional[UUID] = None

    @field_validator("current_status_id", mode="before")
    @classmethod
    def empty_status_to_none(cls, v):
        if isinstance(v, str) and not v.strip():
            return None
        return v


class ClientUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Optional[str] = Field(None, min_length=1, max_length=120)
    company_name: Optional[str] = Field(None, max_length=120)
    phone: Optional[str] = Field(None, min_length=10, max_length=20)
    email: Optional[EmailStr] = Field(None, max_length=254)
    alternate_phone: Optional[str] = Field(None, max_length=20)
    designation: Optional[str] = Field(None, max_length=120)
    lead_source: Optional[str] = Field(None, max_length=100)
    priority: Optional[Priority] = None
    is_lead: Optional[bool] = None
    application_no: Optional[str] = Field(None, max_length=100)
    reference_no: Optional[str] = Field(None, max_length=100)
    pin_code: Optional[str] = Field(None, max_length=10)
    address: Optional[str] = Field(None, max_length=1000)
    eb_consumer_number: Optional[str] = Field(None, max_length=50)
    aadhaar_card: Optional[str] = None
    pan_card: Optional[str] = None
    bank_passbook: Optional[str] = None
    passport_photo: Optional[str] = None
    other_docs: Optional[List[OtherDocItem]] = Field(None, max_length=10)
    notes: Optional[str] = Field(None, max_length=5000)
    current_status_id: Optional[UUID] = None

    @field_validator(
        "email",
        "lead_source",
        "current_status_id",
        "alternate_phone",
        "company_name",
        "designation",
        "notes",
        "pin_code",
        "address",
        "eb_consumer_number",
        "aadhaar_card",
        "pan_card",
        "bank_passbook",
        "passport_photo",
        "application_no",
        "reference_no",
        mode="before",
    )
    @classmethod
    def empty_str_to_none(cls, v):
        if isinstance(v, str):
            return _clean_optional_str(v)
        return v

    @field_validator("name", mode="before")
    @classmethod
    def normalize_name(cls, v):
        if v is None:
            return None
        cleaned = str(v).strip()
        if not cleaned:
            raise ValueError("Client or Lead name cannot be empty")
        return cleaned

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, v):
        if isinstance(v, str):
            cleaned = v.strip().lower()
            return cleaned if cleaned else None
        return v

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return normalize_indian_phone(v)

    @field_validator("alternate_phone")
    @classmethod
    def validate_alt_phone(cls, v: Optional[str]) -> Optional[str]:
        if not v:
            return None
        return normalize_indian_phone(v)

    @field_validator("pin_code")
    @classmethod
    def validate_pin_code(cls, v: Optional[str]) -> Optional[str]:
        if not v:
            return None
        if not PIN_CODE_RE.match(v):
            raise ValueError("PIN code must be 6 digits")
        return v

    @field_validator("aadhaar_card", "pan_card", "bank_passbook", "passport_photo")
    @classmethod
    def validate_doc_images(cls, v: Optional[str]) -> Optional[str]:
        return _validate_safe_image_data_url(v)


class StatusUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status_id: UUID
    notes: Optional[str] = Field(None, max_length=2000)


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
    application_no: Optional[str] = None
    reference_no: Optional[str] = None
    pin_code: Optional[str] = None
    address: Optional[str] = None
    eb_consumer_number: Optional[str] = None
    aadhaar_card: Optional[str] = None
    pan_card: Optional[str] = None
    bank_passbook: Optional[str] = None
    passport_photo: Optional[str] = None
    other_docs: Optional[List[OtherDocOut]] = None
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
