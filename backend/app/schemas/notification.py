from pydantic import BaseModel, ConfigDict
from typing import Optional
from uuid import UUID
from datetime import datetime, date, time
from app.models.notification import NotificationType


class NotificationOut(BaseModel):
    id: UUID
    user_id: UUID
    type: NotificationType
    title: str
    body: Optional[str] = None
    client_id: Optional[UUID] = None
    follow_up_id: Optional[UUID] = None
    is_read: bool
    read_at: Optional[datetime] = None
    created_at: datetime
    # Enriched fields for follow-up reminder notifications
    client_name: Optional[str] = None
    client_phone: Optional[str] = None
    follow_up_title: Optional[str] = None
    follow_up_date: Optional[date] = None
    follow_up_time: Optional[time] = None
    follow_up_status: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class UnreadCountOut(BaseModel):
    count: int


class DashboardStats(BaseModel):
    total_clients: int
    new_leads: int
    follow_ups_today: int
    upcoming_follow_ups: int
    overdue_follow_ups: int
    won_leads: int
    lost_leads: int
