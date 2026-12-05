import uuid
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import List, Optional

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models.expense import Expense, ExpenseSplit
from app.models.group import Group, GroupMember
from app.models.receipt import Receipt
from app.models.user import User
from app.routers.deps import require_group_member
from app.schemas.expense import (
    ExpenseCreateRequest,
    ExpenseListResponse,
    ExpenseParticipantResponse,
    ExpenseResponse,
    ExpenseUpdateRequest,
    ExpenseUserSummary,
)
from app.services.audit_service import record_audit_log


def _validate_group_participants(
    db: Session,
    group_id: uuid.UUID,
    payer_id: uuid.UUID,
    participant_ids: List[uuid.UUID],
) -> None:
    """Ensure payer and every participant are active members of the target group."""
    member_rows = (
        db.execute(select(GroupMember.user_id).where(GroupMember.group_id == group_id))
        .scalars()
        .all()
    )
    member_ids = set(member_rows)

    if payer_id not in member_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Payer must be a member of the group",
        )

    invalid_participants = [uid for uid in participant_ids if uid not in member_ids]
    if invalid_participants:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Every participant must be a member of the group",
        )


def _to_expense_response(expense: Expense) -> ExpenseResponse:
    ordered_splits = sorted(expense.splits, key=lambda s: s.user.full_name.lower())
    participants = [
        ExpenseParticipantResponse(
            user_id=split.user.id,
            full_name=split.user.full_name,
            email=split.user.email,
            avatar_color=split.user.avatar_color,
            owed_amount=split.owed_amount,
            percentage=split.percentage,
            shares=split.shares,
        )
        for split in ordered_splits
    ]

    linked_receipt_id = expense.receipts[0].id if expense.receipts else None
    return ExpenseResponse(
        id=expense.id,
        group_id=expense.group_id,
        group_name=expense.group.name if expense.group else None,
        description=expense.description,
        merchant=expense.merchant,
        receipt_id=linked_receipt_id,
        amount=expense.amount,
        currency=expense.currency,
        payer_id=expense.paid_by,
        payer=ExpenseUserSummary.model_validate(expense.payer),
        created_by=expense.created_by,
        creator=ExpenseUserSummary.model_validate(expense.creator),
        expense_date=expense.expense_date,
        category=expense.category,
        notes=expense.notes,
        split_method=expense.split_method,
        participant_ids=[p.user_id for p in participants],
        participants=participants,
        created_at=expense.created_at,
        updated_at=expense.updated_at,
    )


def _load_expense_with_relations(
    db: Session, group_id: uuid.UUID, expense_id: uuid.UUID
) -> Expense:
    expense = (
        db.query(Expense)
        .options(
            joinedload(Expense.group),
            joinedload(Expense.payer),
            joinedload(Expense.creator),
            joinedload(Expense.splits).joinedload(ExpenseSplit.user),
            joinedload(Expense.receipts),
        )
        .filter(Expense.id == expense_id, Expense.group_id == group_id)
        .first()
    )
    if expense is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Expense not found in this group",
        )
    return expense


def create_expense(
    db: Session,
    group_id: uuid.UUID,
    current_user: User,
    payload: ExpenseCreateRequest,
) -> ExpenseResponse:
    """Create a group expense and store participant records atomically."""
    require_group_member(group_id, current_user, db)
    _validate_group_participants(db, group_id, payload.payer_id, payload.participant_ids)

    try:
        expense = Expense(
            group_id=group_id,
            paid_by=payload.payer_id,
            created_by=current_user.id,
            description=payload.description,
            category=payload.category,
            notes=payload.notes,
            amount=payload.amount,
            currency=payload.currency,
            split_method="equal",
            expense_date=payload.expense_date,
        )
        db.add(expense)
        db.flush()

        # Phase 3 records participants without calculating split amounts (deferred to Phase 4).
        for participant_id in payload.participant_ids:
            db.add(
                ExpenseSplit(
                    expense_id=expense.id,
                    user_id=participant_id,
                    owed_amount=Decimal("0.00"),
                )
            )

        record_audit_log(
            db,
            group_id=group_id,
            actor_id=current_user.id,
            entity_type="expense",
            entity_id=expense.id,
            action="created",
            summary=f"Created expense '{expense.description}' ({expense.currency} {expense.amount})",
            details={
                "description": expense.description,
                "amount": str(expense.amount),
                "currency": expense.currency,
                "payer_id": str(expense.paid_by),
                "participant_ids": [str(uid) for uid in payload.participant_ids],
                "expense_date": expense.expense_date.isoformat(),
                "category": expense.category,
            },
        )
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise

    loaded = _load_expense_with_relations(db, group_id, expense.id)
    return _to_expense_response(loaded)


def list_group_expenses(
    db: Session,
    group_id: uuid.UUID,
    current_user: User,
    *,
    page: int = 1,
    page_size: int = 20,
    search: Optional[str] = None,
    payer_id: Optional[uuid.UUID] = None,
    category: Optional[str] = None,
    date_from: Optional[date] = None,
    date_to: Optional[date] = None,
) -> ExpenseListResponse:
    """List paginated, filtered expenses for a group (newest first)."""
    require_group_member(group_id, current_user, db)

    filters = [Expense.group_id == group_id]
    if search and search.strip():
        filters.append(Expense.description.ilike(f"%{search.strip()}%"))
    if payer_id is not None:
        filters.append(Expense.paid_by == payer_id)
    if category and category.strip():
        filters.append(Expense.category == category.strip())
    if date_from is not None:
        filters.append(Expense.expense_date >= date_from)
    if date_to is not None:
        filters.append(Expense.expense_date <= date_to)

    total = db.query(func.count(Expense.id)).filter(*filters).scalar() or 0
    total_amount_raw = db.query(func.coalesce(func.sum(Expense.amount), 0)).filter(*filters).scalar()
    total_amount = Decimal(str(total_amount_raw)).quantize(Decimal("0.01"))

    expenses = (
        db.query(Expense)
        .options(
            joinedload(Expense.group),
            joinedload(Expense.payer),
            joinedload(Expense.creator),
            joinedload(Expense.splits).joinedload(ExpenseSplit.user),
            joinedload(Expense.receipts),
        )
        .filter(*filters)
        .order_by(Expense.expense_date.desc(), Expense.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    return ExpenseListResponse(
        items=[_to_expense_response(exp) for exp in expenses],
        total=int(total),
        page=page,
        page_size=page_size,
        total_amount=total_amount,
    )


def list_user_expenses(
    db: Session,
    current_user: User,
    *,
    page: int = 1,
    page_size: int = 20,
    group_id: Optional[uuid.UUID] = None,
    search: Optional[str] = None,
    category: Optional[str] = None,
) -> ExpenseListResponse:
    """List expenses across all groups the authenticated user belongs to."""
    if group_id is not None:
        require_group_member(group_id, current_user, db)

    user_group_ids = (
        db.execute(select(GroupMember.group_id).where(GroupMember.user_id == current_user.id))
        .scalars()
        .all()
    )
    if not user_group_ids:
        return ExpenseListResponse(
            items=[], total=0, page=page, page_size=page_size, total_amount=Decimal("0.00")
        )

    filters = [Expense.group_id.in_(user_group_ids)]
    if group_id is not None:
        filters.append(Expense.group_id == group_id)
    if search and search.strip():
        filters.append(Expense.description.ilike(f"%{search.strip()}%"))
    if category and category.strip():
        filters.append(Expense.category == category.strip())

    total = db.query(func.count(Expense.id)).filter(*filters).scalar() or 0
    total_amount_raw = db.query(func.coalesce(func.sum(Expense.amount), 0)).filter(*filters).scalar()
    total_amount = Decimal(str(total_amount_raw)).quantize(Decimal("0.01"))

    expenses = (
        db.query(Expense)
        .options(
            joinedload(Expense.group),
            joinedload(Expense.payer),
            joinedload(Expense.creator),
            joinedload(Expense.splits).joinedload(ExpenseSplit.user),
            joinedload(Expense.receipts),
        )
        .filter(*filters)
        .order_by(Expense.expense_date.desc(), Expense.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    return ExpenseListResponse(
        items=[_to_expense_response(exp) for exp in expenses],
        total=int(total),
        page=page,
        page_size=page_size,
        total_amount=total_amount,
    )


def get_expense_details(
    db: Session,
    group_id: uuid.UUID,
    expense_id: uuid.UUID,
    current_user: User,
) -> ExpenseResponse:
    """Retrieve a single expense belonging to a group the user is a member of."""
    require_group_member(group_id, current_user, db)
    expense = _load_expense_with_relations(db, group_id, expense_id)
    return _to_expense_response(expense)


def _require_expense_modify_permission(
    expense: Expense,
    membership: GroupMember,
    current_user: User,
) -> None:
    """Only the expense creator or a group admin can edit or delete an expense."""
    if expense.created_by != current_user.id and membership.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the expense creator or a group admin can modify this expense",
        )


def update_expense(
    db: Session,
    group_id: uuid.UUID,
    expense_id: uuid.UUID,
    current_user: User,
    payload: ExpenseUpdateRequest,
) -> ExpenseResponse:
    """Update an expense and its participants atomically (creator or group admin only)."""
    _, membership = require_group_member(group_id, current_user, db)
    expense = _load_expense_with_relations(db, group_id, expense_id)
    _require_expense_modify_permission(expense, membership, current_user)
    _validate_group_participants(db, group_id, payload.payer_id, payload.participant_ids)

    previous_snapshot = {
        "description": expense.description,
        "amount": str(expense.amount),
        "currency": expense.currency,
        "payer_id": str(expense.paid_by),
        "expense_date": expense.expense_date.isoformat(),
        "category": expense.category,
    }

    try:
        expense.description = payload.description
        expense.amount = payload.amount
        expense.currency = payload.currency
        expense.paid_by = payload.payer_id
        expense.expense_date = payload.expense_date
        expense.category = payload.category
        expense.notes = payload.notes
        expense.updated_at = datetime.now(timezone.utc)

        # Replace participant set cleanly without leaving orphan splits
        expense.splits.clear()
        db.flush()
        for participant_id in payload.participant_ids:
            expense.splits.append(
                ExpenseSplit(
                    expense_id=expense.id,
                    user_id=participant_id,
                    owed_amount=Decimal("0.00"),
                )
            )

        record_audit_log(
            db,
            group_id=group_id,
            actor_id=current_user.id,
            entity_type="expense",
            entity_id=expense.id,
            action="updated",
            summary=f"Updated expense '{expense.description}' ({expense.currency} {expense.amount})",
            details={
                "before": previous_snapshot,
                "after": {
                    "description": expense.description,
                    "amount": str(expense.amount),
                    "currency": expense.currency,
                    "payer_id": str(expense.paid_by),
                    "participant_ids": [str(uid) for uid in payload.participant_ids],
                    "expense_date": expense.expense_date.isoformat(),
                    "category": expense.category,
                },
            },
        )
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise

    db.expire_all()
    refreshed = _load_expense_with_relations(db, group_id, expense_id)
    return _to_expense_response(refreshed)


def delete_expense(
    db: Session,
    group_id: uuid.UUID,
    expense_id: uuid.UUID,
    current_user: User,
) -> None:
    """Delete an expense and its splits atomically while recording an audit log."""
    _, membership = require_group_member(group_id, current_user, db)
    expense = _load_expense_with_relations(db, group_id, expense_id)
    _require_expense_modify_permission(expense, membership, current_user)

    audit_details = {
        "description": expense.description,
        "amount": str(expense.amount),
        "currency": expense.currency,
        "payer_id": str(expense.paid_by),
        "expense_date": expense.expense_date.isoformat(),
    }
    summary = f"Deleted expense '{expense.description}' ({expense.currency} {expense.amount})"

    try:
        # Preserve linked receipt metadata & files when an expense is deleted
        linked_receipts = (
            db.query(Receipt).filter(Receipt.expense_id == expense_id).all()
        )
        for rec in linked_receipts:
            rec.expense_id = None
            if rec.status == "LINKED":
                rec.status = "PARSED"

        db.delete(expense)
        db.flush()
        record_audit_log(
            db,
            group_id=group_id,
            actor_id=current_user.id,
            entity_type="expense",
            entity_id=expense_id,
            action="deleted",
            summary=summary,
            details=audit_details,
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
