import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel


class AuditLogItemResponse(BaseModel):
    id: uuid.UUID
    group_id: uuid.UUID
    group_name: str
    actor_id: uuid.UUID
    actor_name: str
    actor_email: str
    actor_avatar_color: str
    entity_type: str
    entity_id: uuid.UUID
    action: str
    summary: str
    details: Optional[Dict[str, Any]] = None
    created_at: datetime


class AuditLogListResponse(BaseModel):
    items: List[AuditLogItemResponse]
    total: int
    page: int
    page_size: int
