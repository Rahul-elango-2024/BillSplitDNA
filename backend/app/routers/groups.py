import uuid
from typing import List

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.user import User
from app.routers.deps import get_current_user
from app.schemas.common import MessageResponse
from app.schemas.group import (
    AddMemberRequest,
    GroupCreateRequest,
    GroupDetailResponse,
    GroupMemberResponse,
    GroupSummaryResponse,
    GroupUpdateRequest,
)
from app.services.group_service import (
    add_group_member,
    create_group,
    delete_group,
    get_group_details,
    list_group_members,
    list_user_groups,
    remove_group_member,
    update_group,
)

router = APIRouter(prefix="/api/groups", tags=["groups"])


@router.post("", response_model=GroupDetailResponse, status_code=status.HTTP_201_CREATED)
def create_group_endpoint(
    payload: GroupCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupDetailResponse:
    """Create a new group and assign the authenticated creator as admin."""
    return create_group(db, current_user, payload)


@router.get("", response_model=List[GroupSummaryResponse])
def list_groups_endpoint(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[GroupSummaryResponse]:
    """List all groups where the authenticated user is a member."""
    return list_user_groups(db, current_user)


@router.get("/{group_id}", response_model=GroupDetailResponse)
def get_group_endpoint(
    group_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupDetailResponse:
    """Fetch group details and members for an authorized group member."""
    return get_group_details(db, group_id, current_user)


@router.put("/{group_id}", response_model=GroupDetailResponse)
def update_group_endpoint(
    group_id: uuid.UUID,
    payload: GroupUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupDetailResponse:
    """Update group name, description, or currency (admin only)."""
    return update_group(db, group_id, current_user, payload)


@router.delete("/{group_id}", response_model=MessageResponse)
def delete_group_endpoint(
    group_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Delete a group and its memberships (admin only)."""
    delete_group(db, group_id, current_user)
    return MessageResponse(detail="Group deleted successfully")


@router.get("/{group_id}/members", response_model=List[GroupMemberResponse])
def list_members_endpoint(
    group_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[GroupMemberResponse]:
    """List all members of a group (member only)."""
    return list_group_members(db, group_id, current_user)


@router.post(
    "/{group_id}/members",
    response_model=GroupMemberResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_member_endpoint(
    group_id: uuid.UUID,
    payload: AddMemberRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupMemberResponse:
    """Add a registered user to the group by email (admin only)."""
    return add_group_member(db, group_id, current_user, payload)


@router.delete("/{group_id}/members/{user_id}", response_model=MessageResponse)
def remove_member_endpoint(
    group_id: uuid.UUID,
    user_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Remove a member from the group (admin only; cannot remove the last admin)."""
    remove_group_member(db, group_id, current_user, user_id)
    return MessageResponse(detail="Member removed successfully")
