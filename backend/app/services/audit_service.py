import uuid
from datetime import date, datetime, time, timezone
from typing import Any, Dict, Optional

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models.audit_log import AuditLog
from app.models.group import GroupMember
from app.models.user import User
from app.routers.deps import require_group_member
from app.schemas.history import AuditLogItemResponse, AuditLogListResponse


def record_audit_log(
    db: Session,
    *,
    group_id: uuid.UUID,
    actor_id: uuid.UUID,
    entity_type: str,
    entity_id: uuid.UUID,
    action: str,
    summary: str,
    details: Optional[Dict[str, Any]] = None,
) -> AuditLog:
    """Append an immutable audit log entry within the caller's database transaction."""
    entry = AuditLog(
        group_id=group_id,
        actor_id=actor_id,
        entity_type=entity_type,
        entity_id=entity_id,
        action=action,
        summary=summary,
        details=details,
    )
    db.add(entry)
    return entry


def list_audit_logs(
    db: Session,
    current_user: User,
    *,
    group_id: Optional[uuid.UUID] = None,
    entity_type: Optional[str] = None,
    action: Optional[str] = None,
    actor_id: Optional[uuid.UUID] = None,
    date_from: Optional[date] = None,
    date_to: Optional[date] = None,
    search: Optional[str] = None,
    page: int = 1,
    page_size: int = 25,
) -> AuditLogListResponse:
    """Query paginated, filtered audit history scoped strictly to groups the user belongs to."""
    if group_id is not None:
        require_group_member(group_id, current_user, db)
        filters = [AuditLog.group_id == group_id]
    else:
        user_group_ids = (
            db.execute(select(GroupMember.group_id).where(GroupMember.user_id == current_user.id))
            .scalars()
            .all()
        )
        if not user_group_ids:
            return AuditLogListResponse(items=[], total=0, page=page, page_size=page_size)
        filters = [AuditLog.group_id.in_(user_group_ids)]

    if entity_type and entity_type.strip():
        filters.append(AuditLog.entity_type == entity_type.strip().lower())
    if action and action.strip():
        filters.append(AuditLog.action == action.strip().lower())
    if actor_id is not None:
        filters.append(AuditLog.actor_id == actor_id)
    if date_from is not None:
        start_dt = datetime.combine(date_from, time.min, tzinfo=timezone.utc)
        filters.append(AuditLog.created_at >= start_dt)
    if date_to is not None:
        end_dt = datetime.combine(date_to, time.max, tzinfo=timezone.utc)
        filters.append(AuditLog.created_at <= end_dt)
    if search and search.strip():
        filters.append(AuditLog.summary.ilike(f"%{search.strip()}%"))

    total = db.query(func.count(AuditLog.id)).filter(*filters).scalar() or 0
    rows = (
        db.query(AuditLog)
        .options(joinedload(AuditLog.actor), joinedload(AuditLog.group))
        .filter(*filters)
        .order_by(AuditLog.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    items = [
        AuditLogItemResponse(
            id=row.id,
            group_id=row.group_id,
            group_name=row.group.name if row.group else "Group",
            actor_id=row.actor_id,
            actor_name=row.actor.full_name if row.actor else "Member",
            actor_email=row.actor.email if row.actor else "",
            actor_avatar_color=row.actor.avatar_color if row.actor else "#10B981",
            entity_type=row.entity_type,
            entity_id=row.entity_id,
            action=row.action,
            summary=row.summary,
            details=row.details,
            created_at=row.created_at,
        )
        for row in rows
    ]

    return AuditLogListResponse(
        items=items,
        total=int(total),
        page=page,
        page_size=page_size,
    )
