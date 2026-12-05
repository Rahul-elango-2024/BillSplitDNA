import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.user import User
from app.routers.deps import get_current_user
from app.schemas.split import ExpenseSplitSummaryResponse, SplitSaveRequest
from app.services.splitting_service import apply_expense_split, get_expense_split_summary

router = APIRouter(prefix="/api/groups/{group_id}/expenses/{expense_id}", tags=["splitting"])


@router.get("/split", response_model=ExpenseSplitSummaryResponse)
def get_expense_split_endpoint(
    group_id: uuid.UUID,
    expense_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ExpenseSplitSummaryResponse:
    """Return the saved split method, allocations, and reconciliation summary."""
    return get_expense_split_summary(db, group_id, expense_id, current_user)


@router.post("/split", response_model=ExpenseSplitSummaryResponse)
def save_expense_split_endpoint(
    group_id: uuid.UUID,
    expense_id: uuid.UUID,
    payload: SplitSaveRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ExpenseSplitSummaryResponse:
    """Calculate, validate, and persist split allocations for an expense."""
    return apply_expense_split(db, group_id, expense_id, current_user, payload)
