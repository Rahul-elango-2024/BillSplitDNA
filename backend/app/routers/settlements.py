import uuid
from typing import Optional

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.user import User
from app.routers.deps import get_current_user
from app.schemas.settlement import (
    SettlementCreateRequest,
    SettlementListResponse,
    SettlementResponse,
)
from app.services.settlement_service import (
    cancel_settlement,
    complete_settlement,
    get_settlement_details,
    list_settlements,
    record_settlement,
)

router = APIRouter(prefix="/api/groups/{group_id}/settlements", tags=["settlements"])


@router.post("", response_model=SettlementResponse, status_code=status.HTTP_201_CREATED)
def record_settlement_endpoint(
    group_id: uuid.UUID,
    payload: SettlementCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SettlementResponse:
    """Record a new PENDING manual repayment between two group members."""
    return record_settlement(db, group_id, current_user, payload)


@router.get("", response_model=SettlementListResponse)
def list_settlements_endpoint(
    group_id: uuid.UUID,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SettlementListResponse:
    """List paginated settlement history with optional status filter."""
    return list_settlements(
        db, group_id, current_user, page=page, page_size=page_size, status_filter=status_filter
    )


@router.get("/{settlement_id}", response_model=SettlementResponse)
def get_settlement_endpoint(
    group_id: uuid.UUID,
    settlement_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SettlementResponse:
    """Retrieve details for a specific settlement."""
    return get_settlement_details(db, group_id, settlement_id, current_user)


@router.post("/{settlement_id}/complete", response_model=SettlementResponse)
def complete_settlement_endpoint(
    group_id: uuid.UUID,
    settlement_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SettlementResponse:
    """Confirm and mark an eligible PENDING settlement as COMPLETED."""
    return complete_settlement(db, group_id, settlement_id, current_user)


@router.post("/{settlement_id}/cancel", response_model=SettlementResponse)
def cancel_settlement_endpoint(
    group_id: uuid.UUID,
    settlement_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SettlementResponse:
    """Cancel a PENDING settlement without affecting balances."""
    return cancel_settlement(db, group_id, settlement_id, current_user)
