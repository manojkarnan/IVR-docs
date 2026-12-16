from pydantic import BaseModel, ConfigDict
from typing import Optional
from uuid import UUID


class StatusOut(BaseModel):
    id: UUID
    name: str
    slug: str
    color: str
    order_index: int
    category: Optional[str] = "client"
    is_system: bool

    model_config = ConfigDict(from_attributes=True)
