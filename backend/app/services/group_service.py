import uuid
from typing import List

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.models.group import Group, GroupMember
from app.models.user import User
from app.routers.deps import require_group_admin, require_group_member
from app.schemas.group import (
    AddMemberRequest,
    GroupCreateRequest,
    GroupCreatorResponse,
    GroupDetailResponse,
    GroupMemberResponse,
    GroupSummaryResponse,
    GroupUpdateRequest,
)
from app.services.audit_service import record_audit_log


def _to_member_response(membership: GroupMember) -> GroupMemberResponse:
    return GroupMemberResponse(
        user_id=membership.user.id,
        full_name=membership.user.full_name,
        email=membership.user.email,
        avatar_color=membership.user.avatar_color,
        role=membership.role,
        joined_at=membership.joined_at,
    )


def _build_group_detail(db: Session, group: Group, my_role: str) -> GroupDetailResponse:
    memberships = (
        db.query(GroupMember)
        .options(joinedload(GroupMember.user))
        .filter(GroupMember.group_id == group.id)
        .order_by(GroupMember.role.asc(), GroupMember.joined_at.asc())
        .all()
    )
    creator = db.get(User, group.created_by)
    member_items = [_to_member_response(m) for m in memberships]
    return GroupDetailResponse(
        id=group.id,
        name=group.name,
        description=group.description,
        currency=group.currency,
        created_by=group.created_by,
        creator=GroupCreatorResponse.model_validate(creator),
        my_role=my_role,
        member_count=len(member_items),
        created_at=group.created_at,
        updated_at=group.updated_at,
        members=member_items,
    )


def create_group(db: Session, current_user: User, payload: GroupCreateRequest) -> GroupDetailResponse:
    """Create a group and assign the creator as an admin member atomically."""
    group = Group(
        name=payload.name,
        description=payload.description,
        currency=payload.currency,
        created_by=current_user.id,
    )
    db.add(group)
    db.flush()

    membership = GroupMember(
        group_id=group.id,
        user_id=current_user.id,
        role="admin",
    )
    db.add(membership)
    record_audit_log(
        db,
        group_id=group.id,
        actor_id=current_user.id,
        entity_type="group",
        entity_id=group.id,
        action="created",
        summary=f"Created group '{group.name}' ({group.currency})",
        details={"name": group.name, "currency": group.currency},
    )
    db.commit()
    db.refresh(group)
    return _build_group_detail(db, group, my_role="admin")


def list_user_groups(db: Session, current_user: User) -> List[GroupSummaryResponse]:
    """List only groups the authenticated user belongs to, including member counts."""
    count_subq = (
        select(
            GroupMember.group_id.label("group_id"),
            func.count(GroupMember.id).label("member_count"),
        )
        .group_by(GroupMember.group_id)
        .subquery()
    )

    rows = (
        db.execute(
            select(Group, GroupMember.role, count_subq.c.member_count)
            .join(GroupMember, GroupMember.group_id == Group.id)
            .join(count_subq, count_subq.c.group_id == Group.id)
            .where(GroupMember.user_id == current_user.id)
            .order_by(Group.created_at.desc())
        )
        .all()
    )

    return [
        GroupSummaryResponse(
            id=group.id,
            name=group.name,
            description=group.description,
            currency=group.currency,
            created_by=group.created_by,
            created_at=group.created_at,
            updated_at=group.updated_at,
            member_count=int(member_count),
            my_role=my_role,
        )
        for group, my_role, member_count in rows
    ]


def get_group_details(
    db: Session, group_id: uuid.UUID, current_user: User
) -> GroupDetailResponse:
    """Return full details and member list for a group the user belongs to."""
    group, membership = require_group_member(group_id, current_user, db)
    return _build_group_detail(db, group, my_role=membership.role)


def update_group(
    db: Session,
    group_id: uuid.UUID,
    current_user: User,
    payload: GroupUpdateRequest,
) -> GroupDetailResponse:
    """Update group metadata; restricted to group admins."""
    group, membership = require_group_admin(group_id, current_user, db)

    if payload.name is not None:
        group.name = payload.name
    if "description" in payload.model_fields_set:
        group.description = payload.description
    if payload.currency is not None:
        group.currency = payload.currency

    db.add(group)
    record_audit_log(
        db,
        group_id=group.id,
        actor_id=current_user.id,
        entity_type="group",
        entity_id=group.id,
        action="updated",
        summary=f"Updated group '{group.name}'",
        details={"name": group.name, "currency": group.currency},
    )
    db.commit()
    db.refresh(group)
    return _build_group_detail(db, group, my_role=membership.role)


def delete_group(db: Session, group_id: uuid.UUID, current_user: User) -> None:
    """Delete a group and cascade related memberships safely; restricted to group admins."""
    group, _ = require_group_admin(group_id, current_user, db)
    db.delete(group)
    db.commit()


def list_group_members(
    db: Session, group_id: uuid.UUID, current_user: User
) -> List[GroupMemberResponse]:
    """List all members of a group for an authorized group member."""
    require_group_member(group_id, current_user, db)
    memberships = (
        db.query(GroupMember)
        .options(joinedload(GroupMember.user))
        .filter(GroupMember.group_id == group_id)
        .order_by(GroupMember.role.asc(), GroupMember.joined_at.asc())
        .all()
    )
    return [_to_member_response(m) for m in memberships]


def add_group_member(
    db: Session,
    group_id: uuid.UUID,
    current_user: User,
    payload: AddMemberRequest,
) -> GroupMemberResponse:
    """Add an existing registered user to the group as a standard member (admin only)."""
    require_group_admin(group_id, current_user, db)

    target_user = db.execute(
        select(User).where(User.email == payload.email)
    ).scalar_one_or_none()
    if target_user is None or not target_user.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active registered user found with that email address",
        )

    existing = (
        db.query(GroupMember)
        .filter(GroupMember.group_id == group_id, GroupMember.user_id == target_user.id)
        .first()
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="User is already a member of this group",
        )

    membership = GroupMember(
        group_id=group_id,
        user_id=target_user.id,
        role="member",
    )
    db.add(membership)
    record_audit_log(
        db,
        group_id=group_id,
        actor_id=current_user.id,
        entity_type="member",
        entity_id=target_user.id,
        action="member_added",
        summary=f"Added {target_user.full_name} to the group",
        details={"user_id": str(target_user.id), "email": target_user.email},
    )
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="User is already a member of this group",
        ) from exc

    db.refresh(membership)
    membership.user = target_user
    return _to_member_response(membership)


def remove_group_member(
    db: Session,
    group_id: uuid.UUID,
    current_user: User,
    target_user_id: uuid.UUID,
) -> None:
    """Remove a member from the group while guaranteeing at least one admin remains."""
    require_group_admin(group_id, current_user, db)

    target_membership = (
        db.query(GroupMember)
        .filter(GroupMember.group_id == group_id, GroupMember.user_id == target_user_id)
        .first()
    )
    if target_membership is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Member not found in this group",
        )

    if target_membership.role == "admin":
        admin_count = (
            db.query(func.count(GroupMember.id))
            .filter(GroupMember.group_id == group_id, GroupMember.role == "admin")
            .scalar()
        )
        if admin_count <= 1:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot remove the last admin from the group",
            )

    target_user = db.get(User, target_user_id)
    target_name = target_user.full_name if target_user else str(target_user_id)
    db.delete(target_membership)
    record_audit_log(
        db,
        group_id=group_id,
        actor_id=current_user.id,
        entity_type="member",
        entity_id=target_user_id,
        action="member_removed",
        summary=f"Removed {target_name} from the group",
        details={"user_id": str(target_user_id)},
    )
    db.commit()
