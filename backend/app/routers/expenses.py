import uuid
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.user import User
from app.routers.deps import get_current_user
from app.schemas.common import MessageResponse
from app.schemas.expense import (
    ExpenseCreateRequest,
    ExpenseListResponse,
    ExpenseResponse,
    ExpenseUpdateRequest,
)
from app.services.expense_service import (
    create_expense,
    delete_expense,
    get_expense_details,
    list_group_expenses,
    list_user_expenses,
    update_expense,
)

router = APIRouter(prefix="/api", tags=["expenses"])


@router.get("/expenses", response_model=ExpenseListResponse)
def list_all_user_expenses_endpoint(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    group_id: Optional[uuid.UUID] = Query(default=None),
    search: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ExpenseListResponse:
    """List expenses across all groups the authenticated user belongs to."""
    return list_user_expenses(
        db,
        current_user,
        page=page,
        page_size=page_size,
        group_id=group_id,
        search=search,
        category=category,
    )


@router.post(
    "/groups/{group_id}/expenses",
    response_model=ExpenseResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_expense_endpoint(
    group_id: uuid.UUID,
    payload: ExpenseCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ExpenseResponse:
    """Create a new expense within a group."""
    return create_expense(db, group_id, current_user, payload)


@router.get("/groups/{group_id}/expenses", response_model=ExpenseListResponse)
def list_group_expenses_endpoint(
    group_id: uuid.UUID,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    search: Optional[str] = Query(default=None),
    payer_id: Optional[uuid.UUID] = Query(default=None),
    category: Optional[str] = Query(default=None),
    date_from: Optional[date] = Query(default=None),
    date_to: Optional[date] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ExpenseListResponse:
    """List paginated, filtered expenses for a group (newest first)."""
    return list_group_expenses(
        db,
        group_id,
        current_user,
        page=page,
        page_size=page_size,
        search=search,
        payer_id=payer_id,
        category=category,
        date_from=date_from,
        date_to=date_to,
    )


@router.get("/groups/{group_id}/expenses/{expense_id}", response_model=ExpenseResponse)
def get_expense_endpoint(
    group_id: uuid.UUID,
    expense_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ExpenseResponse:
    """Retrieve details of a specific expense inside a group."""
    return get_expense_details(db, group_id, expense_id, current_user)


@router.put("/groups/{group_id}/expenses/{expense_id}", response_model=ExpenseResponse)
def update_expense_endpoint(
    group_id: uuid.UUID,
    expense_id: uuid.UUID,
    payload: ExpenseUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ExpenseResponse:
    """Edit an expense (creator or group admin only)."""
    return update_expense(db, group_id, expense_id, current_user, payload)


@router.delete("/groups/{group_id}/expenses/{expense_id}", response_model=MessageResponse)
def delete_expense_endpoint(
    group_id: uuid.UUID,
    expense_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Delete an expense and its split records safely (creator or group admin only)."""
    delete_expense(db, group_id, expense_id, current_user)
    return MessageResponse(detail="Expense deleted successfully")
