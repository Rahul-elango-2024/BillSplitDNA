import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.user import User
from app.routers.deps import get_current_user
from app.schemas.balance import (
    GroupBalanceSummaryResponse,
    GroupBalancesResponse,
    GroupDebtsResponse,
)
from app.services.balance_service import get_group_balance_summary, get_group_balances
from app.services.settlement_service import generate_settlement_suggestions

router = APIRouter(prefix="/api/groups/{group_id}", tags=["balances"])


@router.get("/balances", response_model=GroupBalancesResponse)
def get_group_balances_endpoint(
    group_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupBalancesResponse:
    """Return per-member paid, share, settlement, and net balance breakdown."""
    return get_group_balances(db, group_id, current_user)


@router.get("/balances/summary", response_model=GroupBalanceSummaryResponse)
def get_group_balance_summary_endpoint(
    group_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupBalanceSummaryResponse:
    """Return group-level balance totals and reconciliation status."""
    return get_group_balance_summary(db, group_id, current_user)


@router.get("/debts", response_model=GroupDebtsResponse)
def get_group_debts_endpoint(
    group_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupDebtsResponse:
    """Return optimized greedy settlement suggestions (recommendations only)."""
    return generate_settlement_suggestions(db, group_id, current_user)
