"""
Group Balance Calculation Engine for BillSplitDNA.

Formula per member:
    Total Paid = SUM(eligible expense amounts paid by member)
    Total Share = SUM(finalized expense_splits.owed_amount for member)
    Net Balance = (Total Paid - Total Share) + Completed Repayments Sent - Completed Repayments Received

Only expenses whose saved splits reconcile to `expense.amount` are included so
Phase 3 unsplit placeholder rows (`owed_amount = 0.00`) never skew balances.
"""

import uuid
from dataclasses import dataclass
from decimal import Decimal
from typing import Dict, List

from fastapi import HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.models.expense import Expense
from app.models.group import Group, GroupMember
from app.models.settlement import Settlement
from app.models.user import User
from app.routers.deps import require_group_member
from app.schemas.balance import (
    GroupBalanceSummaryResponse,
    GroupBalancesResponse,
    MemberBalanceItem,
)

PAISE = Decimal("0.01")
ZERO = Decimal("0.00")


@dataclass
class LedgerSnapshot:
    group: Group
    members: List[MemberBalanceItem]
    total_expenses: Decimal
    total_paid: Decimal
    total_allocated: Decimal
    total_completed_settlements: Decimal
    total_outstanding_debt: Decimal
    total_outstanding_credit: Decimal
    unsplit_expense_count: int
    unsplit_expense_amount: Decimal
    net_balance_sum: Decimal
    is_reconciled: bool


def compute_group_ledger(db: Session, group_id: uuid.UUID) -> LedgerSnapshot:
    """
    Compute exact Decimal member balances and group reconciliation metrics.

    Raises HTTP 500 if net balances fail to sum to 0.00.
    """
    group = db.get(Group, group_id)
    if group is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found")

    memberships = (
        db.query(GroupMember)
        .options(joinedload(GroupMember.user))
        .filter(GroupMember.group_id == group_id)
        .all()
    )
    users_by_id: Dict[uuid.UUID, User] = {m.user_id: m.user for m in memberships}

    paid_map: Dict[uuid.UUID, Decimal] = {uid: ZERO for uid in users_by_id}
    share_map: Dict[uuid.UUID, Decimal] = {uid: ZERO for uid in users_by_id}
    sent_map: Dict[uuid.UUID, Decimal] = {uid: ZERO for uid in users_by_id}
    received_map: Dict[uuid.UUID, Decimal] = {uid: ZERO for uid in users_by_id}

    expenses = (
        db.query(Expense)
        .options(joinedload(Expense.splits), joinedload(Expense.payer))
        .filter(Expense.group_id == group_id)
        .all()
    )

    total_expenses = ZERO
    total_paid = ZERO
    total_allocated = ZERO
    unsplit_count = 0
    unsplit_amount = ZERO

    for exp in expenses:
        exp_amt = exp.amount.quantize(PAISE)
        split_sum = sum((s.owed_amount for s in exp.splits), ZERO).quantize(PAISE)
        if not exp.splits or split_sum != exp_amt:
            unsplit_count += 1
            unsplit_amount += exp_amt
            continue

        total_expenses += exp_amt
        total_paid += exp_amt
        total_allocated += split_sum

        if exp.paid_by not in users_by_id and exp.payer is not None:
            users_by_id[exp.paid_by] = exp.payer
            paid_map[exp.paid_by] = ZERO
            share_map[exp.paid_by] = ZERO
            sent_map[exp.paid_by] = ZERO
            received_map[exp.paid_by] = ZERO

        paid_map[exp.paid_by] = paid_map.get(exp.paid_by, ZERO) + exp_amt

        for split in exp.splits:
            if split.user_id not in users_by_id:
                user_obj = db.get(User, split.user_id)
                if user_obj is not None:
                    users_by_id[split.user_id] = user_obj
                    paid_map.setdefault(split.user_id, ZERO)
                    share_map.setdefault(split.user_id, ZERO)
                    sent_map.setdefault(split.user_id, ZERO)
                    received_map.setdefault(split.user_id, ZERO)
            share_map[split.user_id] = share_map.get(split.user_id, ZERO) + split.owed_amount.quantize(PAISE)

    completed_settlements = (
        db.query(Settlement)
        .filter(Settlement.group_id == group_id, Settlement.status == "COMPLETED")
        .all()
    )

    total_completed_settlements = ZERO
    for stl in completed_settlements:
        amt = stl.amount.quantize(PAISE)
        total_completed_settlements += amt
        sent_map[stl.payer_id] = sent_map.get(stl.payer_id, ZERO) + amt
        received_map[stl.payee_id] = received_map.get(stl.payee_id, ZERO) + amt

    member_items: List[MemberBalanceItem] = []
    total_credit = ZERO
    total_debt = ZERO
    net_sum = ZERO

    for uid, user_obj in users_by_id.items():
        u_paid = paid_map[uid].quantize(PAISE)
        u_share = share_map[uid].quantize(PAISE)
        u_sent = sent_map[uid].quantize(PAISE)
        u_recv = received_map[uid].quantize(PAISE)
        u_net = (u_paid - u_share + u_sent - u_recv).quantize(PAISE)

        net_sum += u_net
        if u_net > ZERO:
            u_status = "creditor"
            total_credit += u_net
        elif u_net < ZERO:
            u_status = "debtor"
            total_debt += -u_net
        else:
            u_status = "settled"

        member_items.append(
            MemberBalanceItem(
                user_id=uid,
                full_name=user_obj.full_name,
                email=user_obj.email,
                avatar_color=user_obj.avatar_color,
                total_paid=u_paid,
                total_share=u_share,
                repayments_sent=u_sent,
                repayments_received=u_recv,
                net_balance=u_net,
                status=u_status,
            )
        )

    net_sum = net_sum.quantize(PAISE)
    is_reconciled = net_sum == ZERO
    if not is_reconciled:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Group balance reconciliation failed: sum of net balances is {net_sum}",
        )

    member_items.sort(key=lambda m: (-m.net_balance, m.full_name.lower(), str(m.user_id)))

    return LedgerSnapshot(
        group=group,
        members=member_items,
        total_expenses=total_expenses.quantize(PAISE),
        total_paid=total_paid.quantize(PAISE),
        total_allocated=total_allocated.quantize(PAISE),
        total_completed_settlements=total_completed_settlements.quantize(PAISE),
        total_outstanding_debt=total_debt.quantize(PAISE),
        total_outstanding_credit=total_credit.quantize(PAISE),
        unsplit_expense_count=unsplit_count,
        unsplit_expense_amount=unsplit_amount.quantize(PAISE),
        net_balance_sum=net_sum,
        is_reconciled=is_reconciled,
    )


def get_group_balances(
    db: Session, group_id: uuid.UUID, current_user: User
) -> GroupBalancesResponse:
    """Return member-by-member balance breakdown for an authorized group member."""
    require_group_member(group_id, current_user, db)
    ledger = compute_group_ledger(db, group_id)
    return GroupBalancesResponse(
        group_id=ledger.group.id,
        group_name=ledger.group.name,
        currency=ledger.group.currency,
        total_group_expenses=ledger.total_expenses,
        unsplit_expense_count=ledger.unsplit_expense_count,
        unsplit_expense_amount=ledger.unsplit_expense_amount,
        member_count=len(ledger.members),
        net_balance_sum=ledger.net_balance_sum,
        is_reconciled=ledger.is_reconciled,
        members=ledger.members,
    )


def get_group_balance_summary(
    db: Session, group_id: uuid.UUID, current_user: User
) -> GroupBalanceSummaryResponse:
    """Return group-wide reconciliation and debt summary for an authorized group member."""
    require_group_member(group_id, current_user, db)
    ledger = compute_group_ledger(db, group_id)
    return GroupBalanceSummaryResponse(
        group_id=ledger.group.id,
        currency=ledger.group.currency,
        total_expenses=ledger.total_expenses,
        total_paid=ledger.total_paid,
        total_allocated=ledger.total_allocated,
        total_completed_settlements=ledger.total_completed_settlements,
        total_outstanding_debt=ledger.total_outstanding_debt,
        total_outstanding_credit=ledger.total_outstanding_credit,
        unsplit_expense_count=ledger.unsplit_expense_count,
        unsplit_expense_amount=ledger.unsplit_expense_amount,
        net_balance_sum=ledger.net_balance_sum,
        reconciliation_status="RECONCILED" if ledger.is_reconciled else "MISMATCH",
    )
