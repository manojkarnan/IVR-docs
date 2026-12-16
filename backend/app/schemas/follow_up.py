from pydantic import BaseModel, ConfigDict
from typing import Optional
from uuid import UUID
from datetime import date, time, datetime
from app.models.follow_up import FollowUpStatus


class FollowUpBase(BaseModel):
    title: str
    follow_up_date: date
    follow_up_time: Optional[time] = None
    notes: Optional[str] = None


class FollowUpCreate(FollowUpBase):
    client_id: UUID


class FollowUpUpdate(BaseModel):
    title: Optional[str] = None
    follow_up_date: Optional[date] = None
    follow_up_time: Optional[time] = None
    notes: Optional[str] = None


class CompleteFollowUpRequest(BaseModel):
    notes: Optional[str] = None


class FollowUpOut(BaseModel):
    id: UUID
    client_id: UUID
    title: str
    follow_up_date: date
    follow_up_time: Optional[time] = None
    notes: Optional[str] = None
    status: FollowUpStatus
    created_by: UUID
    completed_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    # Embedded client info for list views
    client_name: Optional[str] = None
    client_company: Optional[str] = None
    client_priority: Optional[str] = None
    client_status_name: Optional[str] = None
    client_status_color: Optional[str] = None
    branch: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)
