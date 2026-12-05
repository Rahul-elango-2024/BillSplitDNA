import uuid
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.user import User
from app.routers.deps import get_current_user
from app.schemas.history import AuditLogListResponse
from app.services.audit_service import list_audit_logs

router = APIRouter(prefix="/api", tags=["history"])


@router.get("/history", response_model=AuditLogListResponse)
def list_all_history_endpoint(
    group_id: Optional[uuid.UUID] = Query(default=None),
    entity_type: Optional[str] = Query(default=None),
    action: Optional[str] = Query(default=None),
    actor_id: Optional[uuid.UUID] = Query(default=None),
    date_from: Optional[date] = Query(default=None),
    date_to: Optional[date] = Query(default=None),
    search: Optional[str] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AuditLogListResponse:
    """List paginated transaction & audit history across the user's groups."""
    return list_audit_logs(
        db,
        current_user,
        group_id=group_id,
        entity_type=entity_type,
        action=action,
        actor_id=actor_id,
        date_from=date_from,
        date_to=date_to,
        search=search,
        page=page,
        page_size=page_size,
    )


@router.get("/groups/{group_id}/history", response_model=AuditLogListResponse)
def list_group_history_endpoint(
    group_id: uuid.UUID,
    entity_type: Optional[str] = Query(default=None),
    action: Optional[str] = Query(default=None),
    actor_id: Optional[uuid.UUID] = Query(default=None),
    date_from: Optional[date] = Query(default=None),
    date_to: Optional[date] = Query(default=None),
    search: Optional[str] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AuditLogListResponse:
    """List paginated audit history for a specific group (member only)."""
    return list_audit_logs(
        db,
        current_user,
        group_id=group_id,
        entity_type=entity_type,
        action=action,
        actor_id=actor_id,
        date_from=date_from,
        date_to=date_to,
        search=search,
        page=page,
        page_size=page_size,
    )
