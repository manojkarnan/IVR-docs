from pydantic import BaseModel, ConfigDict
from typing import Optional, Any, Dict
from uuid import UUID
from datetime import datetime
from app.models.activity import ActivityType


class ActivityCreate(BaseModel):
    type: ActivityType = ActivityType.note
    title: str
    description: Optional[str] = None
    metadata: Optional[Dict[str, Any]] = None


class ActivityOut(BaseModel):
    id: UUID
    client_id: UUID
    user_id: Optional[UUID] = None
    type: ActivityType
    title: str
    description: Optional[str] = None
    metadata_: Optional[Dict[str, Any]] = None
    created_at: datetime
    user_name: Optional[str] = None
    client_name: Optional[str] = None
    branch: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class StatusHistoryOut(BaseModel):
    id: UUID
    client_id: UUID
    from_status: Optional[dict] = None
    to_status: dict
    changed_by: Optional[UUID] = None
    notes: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
