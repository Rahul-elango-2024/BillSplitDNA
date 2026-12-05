"""
Smart Settlement Optimization & Repayment Lifecycle Service.

Authorization Policy:
- Viewing balances, debt suggestions, and settlement history: any group member.
- Recording a pending repayment: the sender (`from_user_id == current_user.id`) or a group admin.
- Completing a pending repayment: requires confirmation by the sender (`payer_id == current_user.id`)
  or a group admin. Other group members (including the payee alone) receive HTTP 403.
- Cancelling a pending repayment: sender, creator, or group admin. Completed settlements
  are immutable and cannot be cancelled or deleted.
"""

import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from decimal import Decimal
from typing import Dict, List, Optional

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.models.group import Group, GroupMember
from app.models.settlement import Settlement
from app.models.user import User
from app.routers.deps import require_group_member
from app.schemas.balance import DebtSuggestionItem, GroupDebtsResponse
from app.schemas.settlement import (
    SettlementCreateRequest,
    SettlementListResponse,
    SettlementResponse,
    SettlementUserSummary,
)
from app.services.audit_service import record_audit_log
from app.services.balance_service import PAISE, ZERO, compute_group_ledger


class SettlementValidationError(ValueError):
    """Raised when a settlement fails balance or structural validation."""


@dataclass(frozen=True)
class SuggestedTransfer:
    from_user_id: uuid.UUID
    to_user_id: uuid.UUID
    amount: Decimal


def _to_paise(amount: Decimal) -> int:
    quantized = amount.quantize(PAISE)
    return int((quantized * Decimal("100")).to_integral_exact())


def _from_paise(paise: int) -> Decimal:
    return (Decimal(paise) / Decimal("100")).quantize(PAISE)


def calculate_net_balances(db: Session, group_id: uuid.UUID) -> Dict[uuid.UUID, Decimal]:
    """Return mapping of user_id -> net Decimal balance for a group."""
    ledger = compute_group_ledger(db, group_id)
    return {m.user_id: m.net_balance for m in ledger.members}


def simplify_debts(net_balances: Dict[uuid.UUID, Decimal]) -> List[SuggestedTransfer]:
    """
    Deterministic greedy debt simplification using integer paise.

    Repeatedly matches the largest debtor with the largest creditor,
    transferring min(|debt|, credit) until all balances settle to 0.00.
    """
    paise_map = {uid: _to_paise(bal) for uid, bal in net_balances.items()}
    total_paise = sum(paise_map.values())
    if total_paise != 0:
        raise SettlementValidationError(
            f"Cannot simplify unreconciled balances (net sum: {_from_paise(total_paise)})"
        )

    creditors: List[List[object]] = [
        [paise, uid] for uid, paise in paise_map.items() if paise > 0
    ]
    debtors: List[List[object]] = [
        [-paise, uid] for uid, paise in paise_map.items() if paise < 0
    ]

    suggestions: List[SuggestedTransfer] = []
    while creditors and debtors:
        creditors.sort(key=lambda item: (-int(item[0]), str(item[1])))
        debtors.sort(key=lambda item: (-int(item[0]), str(item[1])))

        cred_paise, cred_id = int(creditors[0][0]), creditors[0][1]
        debt_paise, debt_id = int(debtors[0][0]), debtors[0][1]

        if cred_id == debt_id:
            raise SettlementValidationError("Self-transfer encountered during debt simplification")

        transfer_paise = min(cred_paise, debt_paise)
        if transfer_paise <= 0:
            break

        suggestions.append(
            SuggestedTransfer(
                from_user_id=debt_id,
                to_user_id=cred_id,
                amount=_from_paise(transfer_paise),
            )
        )

        rem_cred = cred_paise - transfer_paise
        rem_debt = debt_paise - transfer_paise

        if rem_cred == 0:
            creditors.pop(0)
        else:
            creditors[0][0] = rem_cred

        if rem_debt == 0:
            debtors.pop(0)
        else:
            debtors[0][0] = rem_debt

    return suggestions


def generate_settlement_suggestions(
    db: Session, group_id: uuid.UUID, current_user: User
) -> GroupDebtsResponse:
    """Compute optimized repayment recommendations without creating settlement rows."""
    require_group_member(group_id, current_user, db)
    ledger = compute_group_ledger(db, group_id)
    users_by_id = {m.user_id: m for m in ledger.members}
    net_map = {m.user_id: m.net_balance for m in ledger.members}

    transfers = simplify_debts(net_map)
    suggestions = [
        DebtSuggestionItem(
            from_user_id=t.from_user_id,
            from_user_name=users_by_id[t.from_user_id].full_name,
            from_avatar_color=users_by_id[t.from_user_id].avatar_color,
            to_user_id=t.to_user_id,
            to_user_name=users_by_id[t.to_user_id].full_name,
            to_avatar_color=users_by_id[t.to_user_id].avatar_color,
            amount=t.amount,
            currency=ledger.group.currency,
            status="SUGGESTED",
        )
        for t in transfers
    ]

    return GroupDebtsResponse(
        group_id=ledger.group.id,
        currency=ledger.group.currency,
        total_outstanding_debt=ledger.total_outstanding_debt,
        is_settled=(ledger.total_outstanding_debt == ZERO),
        note=(
            "These transfers are optimization suggestions only and do not alter balances "
            "until recorded and confirmed as completed."
        ),
        suggestions=suggestions,
    )


def validate_settlement(
    db: Session,
    group_id: uuid.UUID,
    from_user_id: uuid.UUID,
    to_user_id: uuid.UUID,
    amount: Decimal,
) -> None:
    """Validate that a repayment between two group members is valid against live balances."""
    if from_user_id == to_user_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Sender and receiver cannot be the same user",
        )

    quantized_amt = amount.quantize(PAISE)
    if quantized_amt <= ZERO:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Settlement amount must be greater than zero",
        )

    member_ids = {
        row[0]
        for row in db.query(GroupMember.user_id).filter(GroupMember.group_id == group_id).all()
    }
    if from_user_id not in member_ids or to_user_id not in member_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Both sender and receiver must be members of the group",
        )

    ledger = compute_group_ledger(db, group_id)
    balances = {m.user_id: m.net_balance for m in ledger.members}
    sender_net = balances.get(from_user_id, ZERO)
    receiver_net = balances.get(to_user_id, ZERO)

    if sender_net >= ZERO:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Sender does not have an outstanding debt in this group",
        )
    if receiver_net <= ZERO:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Receiver is not owed money in this group",
        )

    sender_debt = -sender_net
    if quantized_amt > sender_debt:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Amount ({quantized_amt}) exceeds sender's outstanding debt ({sender_debt})",
        )
    if quantized_amt > receiver_net:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Amount ({quantized_amt}) exceeds receiver's outstanding credit ({receiver_net})",
        )


def _load_settlement_with_relations(
    db: Session, group_id: uuid.UUID, settlement_id: uuid.UUID
) -> Settlement:
    stl = (
        db.query(Settlement)
        .options(
            joinedload(Settlement.group),
            joinedload(Settlement.payer),
            joinedload(Settlement.payee),
            joinedload(Settlement.creator),
            joinedload(Settlement.completer),
        )
        .filter(Settlement.id == settlement_id, Settlement.group_id == group_id)
        .first()
    )
    if stl is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Settlement not found in this group",
        )
    return stl


def _to_settlement_response(stl: Settlement) -> SettlementResponse:
    return SettlementResponse(
        id=stl.id,
        group_id=stl.group_id,
        from_user_id=stl.payer_id,
        from_user=SettlementUserSummary.model_validate(stl.payer),
        to_user_id=stl.payee_id,
        to_user=SettlementUserSummary.model_validate(stl.payee),
        amount=stl.amount.quantize(PAISE),
        currency=stl.group.currency if stl.group else "INR",
        status=stl.status,
        notes=stl.note,
        created_by=stl.created_by,
        creator=SettlementUserSummary.model_validate(stl.creator),
        completed_by=stl.completed_by,
        completer=SettlementUserSummary.model_validate(stl.completer) if stl.completer else None,
        created_at=stl.created_at,
        completed_at=stl.completed_at,
        cancelled_at=stl.cancelled_at,
    )


def record_settlement(
    db: Session,
    group_id: uuid.UUID,
    current_user: User,
    payload: SettlementCreateRequest,
) -> SettlementResponse:
    """Create a PENDING settlement after validating balances, authorization, and duplicates."""
    _, membership = require_group_member(group_id, current_user, db)

    if current_user.id != payload.from_user_id and membership.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the sender or a group admin can record a repayment for this member",
        )

    try:
        # Serialize concurrent settlement mutations per group
        db.query(Group).filter(Group.id == group_id).with_for_update().first()

        validate_settlement(
            db,
            group_id,
            payload.from_user_id,
            payload.to_user_id,
            payload.amount,
        )

        if payload.idempotency_key:
            dup_key = (
                db.query(Settlement)
                .filter(
                    Settlement.group_id == group_id,
                    Settlement.idempotency_key == payload.idempotency_key,
                )
                .first()
            )
            if dup_key is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Duplicate settlement submission",
                )

        dup_pending = (
            db.query(Settlement)
            .filter(
                Settlement.group_id == group_id,
                Settlement.payer_id == payload.from_user_id,
                Settlement.payee_id == payload.to_user_id,
                Settlement.amount == payload.amount,
                Settlement.status == "PENDING",
            )
            .first()
        )
        if dup_pending is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Duplicate settlement submission: a matching pending settlement already exists",
            )

        stl = Settlement(
            group_id=group_id,
            payer_id=payload.from_user_id,
            payee_id=payload.to_user_id,
            amount=payload.amount,
            status="PENDING",
            note=payload.notes,
            idempotency_key=payload.idempotency_key,
            created_by=current_user.id,
        )
        db.add(stl)
        db.flush()

        record_audit_log(
            db,
            group_id=group_id,
            actor_id=current_user.id,
            entity_type="settlement",
            entity_id=stl.id,
            action="created",
            summary=f"Recorded pending settlement of {stl.amount}",
            details={
                "from_user_id": str(stl.payer_id),
                "to_user_id": str(stl.payee_id),
                "amount": str(stl.amount),
                "status": "PENDING",
                "notes": stl.note,
            },
        )
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate settlement submission",
        ) from exc
    except Exception:
        db.rollback()
        raise

    loaded = _load_settlement_with_relations(db, group_id, stl.id)
    return _to_settlement_response(loaded)


def complete_settlement(
    db: Session,
    group_id: uuid.UUID,
    settlement_id: uuid.UUID,
    current_user: User,
) -> SettlementResponse:
    """Confirm and mark a PENDING settlement as COMPLETED inside a locked transaction."""
    _, membership = require_group_member(group_id, current_user, db)

    try:
        db.query(Group).filter(Group.id == group_id).with_for_update().first()

        stl = (
            db.query(Settlement)
            .filter(Settlement.id == settlement_id, Settlement.group_id == group_id)
            .with_for_update()
            .first()
        )
        if stl is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Settlement not found in this group",
            )

        if current_user.id != stl.payer_id and membership.role != "admin":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the repayment sender or a group admin can confirm completion",
            )

        if stl.status == "COMPLETED":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Settlement is already completed",
            )
        if stl.status == "CANCELLED":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cancelled settlement cannot be completed",
            )

        # Re-validate live balances inside lock to prevent concurrent overpayment
        validate_settlement(db, group_id, stl.payer_id, stl.payee_id, stl.amount)

        now = datetime.now(timezone.utc)
        stl.status = "COMPLETED"
        stl.completed_at = now
        stl.settled_at = now
        stl.completed_by = current_user.id

        record_audit_log(
            db,
            group_id=group_id,
            actor_id=current_user.id,
            entity_type="settlement",
            entity_id=stl.id,
            action="completed",
            summary=f"Completed settlement of {stl.amount}",
            details={
                "from_user_id": str(stl.payer_id),
                "to_user_id": str(stl.payee_id),
                "amount": str(stl.amount),
                "status": "COMPLETED",
            },
        )
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise

    loaded = _load_settlement_with_relations(db, group_id, settlement_id)
    return _to_settlement_response(loaded)


def cancel_settlement(
    db: Session,
    group_id: uuid.UUID,
    settlement_id: uuid.UUID,
    current_user: User,
) -> SettlementResponse:
    """Cancel a PENDING settlement; completed settlements are immutable."""
    _, membership = require_group_member(group_id, current_user, db)

    try:
        db.query(Group).filter(Group.id == group_id).with_for_update().first()

        stl = (
            db.query(Settlement)
            .filter(Settlement.id == settlement_id, Settlement.group_id == group_id)
            .with_for_update()
            .first()
        )
        if stl is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Settlement not found in this group",
            )

        if (
            current_user.id not in (stl.payer_id, stl.created_by)
            and membership.role != "admin"
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the sender, creator, or group admin can cancel this settlement",
            )

        if stl.status == "COMPLETED":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Completed settlements cannot be cancelled or deleted",
            )
        if stl.status == "CANCELLED":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Settlement is already cancelled",
            )

        stl.status = "CANCELLED"
        stl.cancelled_at = datetime.now(timezone.utc)

        record_audit_log(
            db,
            group_id=group_id,
            actor_id=current_user.id,
            entity_type="settlement",
            entity_id=stl.id,
            action="cancelled",
            summary=f"Cancelled pending settlement of {stl.amount}",
            details={
                "from_user_id": str(stl.payer_id),
                "to_user_id": str(stl.payee_id),
                "amount": str(stl.amount),
                "status": "CANCELLED",
            },
        )
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise

    loaded = _load_settlement_with_relations(db, group_id, settlement_id)
    return _to_settlement_response(loaded)


def list_settlements(
    db: Session,
    group_id: uuid.UUID,
    current_user: User,
    *,
    page: int = 1,
    page_size: int = 20,
    status_filter: Optional[str] = None,
) -> SettlementListResponse:
    """List settlement history for a group with pagination and optional status filter."""
    require_group_member(group_id, current_user, db)

    filters = [Settlement.group_id == group_id]
    if status_filter:
        normalized = status_filter.strip().upper()
        if normalized not in {"PENDING", "COMPLETED", "CANCELLED"}:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="status filter must be PENDING, COMPLETED, or CANCELLED",
            )
        filters.append(Settlement.status == normalized)

    total = db.query(func.count(Settlement.id)).filter(*filters).scalar() or 0
    rows = (
        db.query(Settlement)
        .options(
            joinedload(Settlement.group),
            joinedload(Settlement.payer),
            joinedload(Settlement.payee),
            joinedload(Settlement.creator),
            joinedload(Settlement.completer),
        )
        .filter(*filters)
        .order_by(Settlement.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    return SettlementListResponse(
        items=[_to_settlement_response(s) for s in rows],
        total=int(total),
        page=page,
        page_size=page_size,
    )


def get_settlement_details(
    db: Session,
    group_id: uuid.UUID,
    settlement_id: uuid.UUID,
    current_user: User,
) -> SettlementResponse:
    """Retrieve a single settlement inside a group."""
    require_group_member(group_id, current_user, db)
    stl = _load_settlement_with_relations(db, group_id, settlement_id)
    return _to_settlement_response(stl)
