"""
Smart Expense Splitting Engine for BillSplitDNA.

All monetary calculations use Python's `decimal.Decimal` with integer-paise
reconciliation (`0.01` precision). Floating-point types are never used.

Deterministic Rounding Policy:
- Equal Split: Divides integer paise evenly (`divmod(total_paise, n)`). Remainder
  paise are distributed `+0.01` per participant in deterministic participant order.
- Percentage & Share-Based Splits: Uses Hamilton's Largest Remainder Method on
  exact rational numerators (`amount_paise * weight` vs `floored_paise * total_weight`),
  with ties broken deterministically by participant order. This guarantees zero
  division-truncation drift and ensures SUM(owed_amount) == expense_amount.
"""

import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from decimal import Decimal, ROUND_FLOOR
from typing import Iterable, List, Optional, Sequence, Tuple

from fastapi import HTTPException, status
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models.expense import Expense, ExpenseSplit
from app.models.group import GroupMember
from app.models.user import User
from app.routers.deps import require_group_member
from app.schemas.split import (
    ExactAllocationInput,
    ExpenseSplitSummaryResponse,
    PercentageAllocationInput,
    ShareAllocationInput,
    SplitAllocationResponse,
    SplitSaveRequest,
)
from app.services.audit_service import record_audit_log

PAISE_UNIT = Decimal("0.01")
HUNDRED = Decimal("100")


class SplitValidationError(ValueError):
    """Raised when split inputs fail financial or structural validation."""


@dataclass(frozen=True)
class SplitAllocationResult:
    user_id: uuid.UUID
    owed_amount: Decimal
    percentage: Optional[Decimal] = None
    shares: Optional[Decimal] = None


def _to_paise(amount: Decimal) -> int:
    """Convert a validated 2-decimal-place Decimal amount into integer paise."""
    if not isinstance(amount, Decimal) or not amount.is_finite():
        raise SplitValidationError("Amount must be a finite Decimal")
    if amount <= Decimal("0"):
        raise SplitValidationError("Expense amount must be greater than zero")
    exponent = amount.as_tuple().exponent
    if isinstance(exponent, int) and exponent < -2:
        raise SplitValidationError("Amount cannot have more than 2 decimal places")
    quantized = amount.quantize(PAISE_UNIT)
    return int((quantized * HUNDRED).to_integral_exact())


def _from_paise(paise: int) -> Decimal:
    return (Decimal(paise) / HUNDRED).quantize(PAISE_UNIT)


def _validate_unique_users(user_ids: Sequence[uuid.UUID]) -> None:
    if not user_ids:
        raise SplitValidationError("At least one participant is required")
    if len(set(user_ids)) != len(user_ids):
        raise SplitValidationError("Duplicate participants are not allowed")


def distribute_rounding_remainder(
    total_paise: int,
    floored_paise: Sequence[int],
    residual_numerators: Sequence[Decimal],
) -> List[int]:
    """
    Distribute indivisible paise deterministically using Largest Remainder Method.

    Participants with the largest exact fractional residual receive +1 paisa each;
    identical residuals break ties by original participant order (`index` ascending).
    """
    remainder = total_paise - sum(floored_paise)
    if remainder < 0:
        raise SplitValidationError("Floored allocations exceed total expense amount")
    if remainder == 0:
        return list(floored_paise)

    ranked_indices = sorted(
        range(len(floored_paise)),
        key=lambda idx: (-residual_numerators[idx], idx),
    )
    adjusted = list(floored_paise)
    for idx in ranked_indices[:remainder]:
        adjusted[idx] += 1
    return adjusted


def calculate_equal_split(
    total_amount: Decimal,
    participant_ids: Sequence[uuid.UUID],
) -> List[SplitAllocationResult]:
    """Divide `total_amount` equally among unique participants with deterministic paise rounding."""
    _validate_unique_users(participant_ids)
    total_paise = _to_paise(total_amount)
    count = len(participant_ids)
    base_paise, remainder = divmod(total_paise, count)

    results: List[SplitAllocationResult] = []
    for idx, user_id in enumerate(participant_ids):
        paise = base_paise + (1 if idx < remainder else 0)
        results.append(SplitAllocationResult(user_id=user_id, owed_amount=_from_paise(paise)))

    validate_split(total_amount, results)
    return results


def calculate_exact_split(
    total_amount: Decimal,
    allocations: Sequence[Tuple[uuid.UUID, Decimal]],
) -> List[SplitAllocationResult]:
    """Validate and construct exact monetary allocations that reconcile to `total_amount`."""
    user_ids = [uid for uid, _ in allocations]
    _validate_unique_users(user_ids)
    total_paise = _to_paise(total_amount)

    allocated_paise = 0
    results: List[SplitAllocationResult] = []
    for user_id, raw_amount in allocations:
        if not isinstance(raw_amount, Decimal) or not raw_amount.is_finite():
            raise SplitValidationError("Exact split amounts must be finite Decimal values")
        if raw_amount < Decimal("0"):
            raise SplitValidationError("Exact split amounts cannot be negative")
        exponent = raw_amount.as_tuple().exponent
        if isinstance(exponent, int) and exponent < -2:
            raise SplitValidationError("Exact split amounts cannot exceed 2 decimal places")
        quantized = raw_amount.quantize(PAISE_UNIT)
        paise = int((quantized * HUNDRED).to_integral_exact())
        allocated_paise += paise
        results.append(SplitAllocationResult(user_id=user_id, owed_amount=quantized))

    if allocated_paise != total_paise:
        diff = _from_paise(total_paise - allocated_paise)
        raise SplitValidationError(
            f"Exact split amounts must sum to {total_amount.quantize(PAISE_UNIT)} "
            f"(remaining unallocated: {diff})"
        )

    validate_split(total_amount, results)
    return results


def calculate_percentage_split(
    total_amount: Decimal,
    allocations: Sequence[Tuple[uuid.UUID, Decimal]],
) -> List[SplitAllocationResult]:
    """Allocate `total_amount` proportionally by percentage (must sum to exactly 100%)."""
    user_ids = [uid for uid, _ in allocations]
    _validate_unique_users(user_ids)
    total_paise = _to_paise(total_amount)

    total_pct = Decimal("0")
    cleaned_pcts: List[Decimal] = []
    for _, pct in allocations:
        if not isinstance(pct, Decimal) or not pct.is_finite():
            raise SplitValidationError("Percentages must be finite Decimal values")
        if pct < Decimal("0") or pct > HUNDRED:
            raise SplitValidationError("Each percentage must be between 0 and 100")
        exponent = pct.as_tuple().exponent
        if isinstance(exponent, int) and exponent < -4:
            raise SplitValidationError("Percentages cannot exceed 4 decimal places")
        total_pct += pct
        cleaned_pcts.append(pct.quantize(Decimal("0.0001")))

    if total_pct != HUNDRED:
        raise SplitValidationError(
            f"Percentages must sum to exactly 100% (current sum: {total_pct}%)"
        )

    floored: List[int] = []
    residuals: List[Decimal] = []
    for pct in cleaned_pcts:
        numerator = Decimal(total_paise) * pct
        floor_p = int((numerator // HUNDRED).to_integral_value(rounding=ROUND_FLOOR))
        residual = numerator - (Decimal(floor_p) * HUNDRED)
        floored.append(floor_p)
        residuals.append(residual)

    final_paise = distribute_rounding_remainder(total_paise, floored, residuals)
    results = [
        SplitAllocationResult(
            user_id=uid,
            owed_amount=_from_paise(paise),
            percentage=pct,
        )
        for (uid, _), pct, paise in zip(allocations, cleaned_pcts, final_paise)
    ]
    validate_split(total_amount, results)
    return results


def calculate_share_split(
    total_amount: Decimal,
    allocations: Sequence[Tuple[uuid.UUID, Decimal]],
) -> List[SplitAllocationResult]:
    """Allocate `total_amount` proportionally by positive share units."""
    user_ids = [uid for uid, _ in allocations]
    _validate_unique_users(user_ids)
    total_paise = _to_paise(total_amount)

    total_shares = Decimal("0")
    cleaned_shares: List[Decimal] = []
    for _, share in allocations:
        if not isinstance(share, Decimal) or not share.is_finite():
            raise SplitValidationError("Shares must be finite Decimal values")
        if share <= Decimal("0"):
            raise SplitValidationError("Each participant's share must be greater than zero")
        exponent = share.as_tuple().exponent
        if isinstance(exponent, int) and exponent < -4:
            raise SplitValidationError("Shares cannot exceed 4 decimal places")
        total_shares += share
        cleaned_shares.append(share.quantize(Decimal("0.0001")))

    floored: List[int] = []
    residuals: List[Decimal] = []
    for share in cleaned_shares:
        numerator = Decimal(total_paise) * share
        floor_p = int((numerator // total_shares).to_integral_value(rounding=ROUND_FLOOR))
        residual = numerator - (Decimal(floor_p) * total_shares)
        floored.append(floor_p)
        residuals.append(residual)

    final_paise = distribute_rounding_remainder(total_paise, floored, residuals)
    results = [
        SplitAllocationResult(
            user_id=uid,
            owed_amount=_from_paise(paise),
            shares=share,
        )
        for (uid, _), share, paise in zip(allocations, cleaned_shares, final_paise)
    ]
    validate_split(total_amount, results)
    return results


def validate_split(
    total_amount: Decimal,
    allocations: Iterable[SplitAllocationResult],
) -> None:
    """Assert exact reconciliation: SUM(owed_amount) == total_amount with no negative values."""
    items = list(allocations)
    _validate_unique_users([item.user_id for item in items])

    expected_total = total_amount.quantize(PAISE_UNIT)
    running_sum = Decimal("0.00")
    for item in items:
        if item.owed_amount < Decimal("0.00"):
            raise SplitValidationError("Allocated owed_amount cannot be negative")
        running_sum += item.owed_amount.quantize(PAISE_UNIT)

    if running_sum != expected_total:
        raise SplitValidationError(
            f"Reconciliation failed: allocated {running_sum} != expense amount {expected_total}"
        )


def _build_split_summary(db: Session, expense: Expense) -> ExpenseSplitSummaryResponse:
    splits = (
        db.query(ExpenseSplit)
        .options(joinedload(ExpenseSplit.user))
        .filter(ExpenseSplit.expense_id == expense.id)
        .all()
    )
    ordered = sorted(splits, key=lambda s: s.user.full_name.lower())
    allocations = [
        SplitAllocationResponse(
            user_id=s.user.id,
            full_name=s.user.full_name,
            email=s.user.email,
            avatar_color=s.user.avatar_color,
            owed_amount=s.owed_amount.quantize(PAISE_UNIT),
            percentage=s.percentage,
            shares=s.shares,
        )
        for s in ordered
    ]

    expense_amt = expense.amount.quantize(PAISE_UNIT)
    total_allocated = sum((a.owed_amount for a in allocations), Decimal("0.00")).quantize(
        PAISE_UNIT
    )
    remaining = (expense_amt - total_allocated).quantize(PAISE_UNIT)

    return ExpenseSplitSummaryResponse(
        expense_id=expense.id,
        group_id=expense.group_id,
        description=expense.description,
        currency=expense.currency,
        expense_amount=expense_amt,
        split_method=expense.split_method,
        participant_count=len(allocations),
        total_allocated=total_allocated,
        remaining_amount=remaining,
        is_reconciled=(total_allocated == expense_amt and len(allocations) > 0),
        allocations=allocations,
    )


def get_expense_split_summary(
    db: Session,
    group_id: uuid.UUID,
    expense_id: uuid.UUID,
    current_user: User,
) -> ExpenseSplitSummaryResponse:
    """Return the saved split configuration and reconciliation summary for an expense."""
    require_group_member(group_id, current_user, db)
    expense = (
        db.query(Expense)
        .filter(Expense.id == expense_id, Expense.group_id == group_id)
        .first()
    )
    if expense is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Expense not found in this group",
        )
    return _build_split_summary(db, expense)


def compute_split_for_request(
    *,
    expense_amount: Decimal,
    split_method: str,
    participant_ids: Optional[Sequence[uuid.UUID]],
    allocations: Optional[Sequence[dict]],
    member_ids: set[uuid.UUID],
) -> List[SplitAllocationResult]:
    """Validate group membership and compute reconciled Decimal splits for any method."""
    if split_method == "equal":
        ids = list(participant_ids or [])
        if any(uid not in member_ids for uid in ids):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Every participant must be a member of the group",
            )
        return calculate_equal_split(expense_amount, ids)

    if split_method == "exact":
        parsed = [ExactAllocationInput.model_validate(item) for item in (allocations or [])]
        if any(item.user_id not in member_ids for item in parsed):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Every participant must be a member of the group",
            )
        return calculate_exact_split(
            expense_amount, [(item.user_id, item.amount) for item in parsed]
        )

    if split_method == "percentage":
        parsed = [PercentageAllocationInput.model_validate(item) for item in (allocations or [])]
        if any(item.user_id not in member_ids for item in parsed):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Every participant must be a member of the group",
            )
        return calculate_percentage_split(
            expense_amount, [(item.user_id, item.percentage) for item in parsed]
        )

    if split_method == "shares":
        parsed = [ShareAllocationInput.model_validate(item) for item in (allocations or [])]
        if any(item.user_id not in member_ids for item in parsed):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Every participant must be a member of the group",
            )
        return calculate_share_split(
            expense_amount, [(item.user_id, item.shares) for item in parsed]
        )

    raise SplitValidationError(f"Unsupported split method: {split_method}")


def apply_expense_split(
    db: Session,
    group_id: uuid.UUID,
    expense_id: uuid.UUID,
    current_user: User,
    payload: SplitSaveRequest,
) -> ExpenseSplitSummaryResponse:
    """
    Calculate, validate, and atomically persist a split on an expense.

    Locks the expense row (`FOR UPDATE`) to prevent concurrent split races.
    """
    _, membership = require_group_member(group_id, current_user, db)

    try:
        expense = (
            db.query(Expense)
            .filter(Expense.id == expense_id, Expense.group_id == group_id)
            .with_for_update()
            .first()
        )
        if expense is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Expense not found in this group",
            )

        if expense.created_by != current_user.id and membership.role != "admin":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the expense creator or a group admin can configure expense splits",
            )

        member_ids = set(
            db.execute(select(GroupMember.user_id).where(GroupMember.group_id == group_id))
            .scalars()
            .all()
        )

        computed = compute_split_for_request(
            expense_amount=expense.amount,
            split_method=payload.split_method,
            participant_ids=payload.participant_ids,
            allocations=payload.allocations,
            member_ids=member_ids,
        )

        # Replace existing split rows atomically
        db.query(ExpenseSplit).filter(ExpenseSplit.expense_id == expense.id).delete(
            synchronize_session=False
        )
        db.flush()

        for item in computed:
            db.add(
                ExpenseSplit(
                    expense_id=expense.id,
                    user_id=item.user_id,
                    owed_amount=item.owed_amount,
                    percentage=item.percentage,
                    shares=item.shares,
                )
            )

        expense.split_method = payload.split_method
        expense.updated_at = datetime.now(timezone.utc)

        record_audit_log(
            db,
            group_id=group_id,
            actor_id=current_user.id,
            entity_type="expense",
            entity_id=expense.id,
            action="split_updated",
            summary=(
                f"Configured {payload.split_method} split for '{expense.description}' "
                f"({expense.currency} {expense.amount})"
            ),
            details={
                "split_method": payload.split_method,
                "expense_amount": str(expense.amount),
                "allocations": [
                    {
                        "user_id": str(c.user_id),
                        "owed_amount": str(c.owed_amount),
                        "percentage": str(c.percentage) if c.percentage is not None else None,
                        "shares": str(c.shares) if c.shares is not None else None,
                    }
                    for c in computed
                ],
            },
        )
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except (SplitValidationError, ValidationError) as exc:
        db.rollback()
        detail = (
            exc.errors()[0].get("msg", "Invalid split allocation")
            if isinstance(exc, ValidationError)
            else str(exc)
        )
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=detail) from exc
    except Exception:
        db.rollback()
        raise

    db.refresh(expense)
    return _build_split_summary(db, expense)
