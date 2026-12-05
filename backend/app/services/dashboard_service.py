from collections import defaultdict
from decimal import Decimal
from typing import Dict, List

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models.audit_log import AuditLog
from app.models.expense import Expense
from app.models.group import Group, GroupMember
from app.models.user import User
from app.schemas.dashboard import (
    DashboardCategorySpend,
    DashboardGroupSnapshot,
    DashboardRecentActivity,
    DashboardRecentExpense,
    DashboardSummaryResponse,
)
from app.services.balance_service import PAISE, ZERO, compute_group_ledger


def get_dashboard_summary(db: Session, current_user: User) -> DashboardSummaryResponse:
    """Aggregate live Phase 2-6 metrics across all groups the user belongs to."""
    count_subq = (
        select(
            GroupMember.group_id.label("group_id"),
            func.count(GroupMember.id).label("member_count"),
        )
        .group_by(GroupMember.group_id)
        .subquery()
    )

    group_rows = (
        db.execute(
            select(Group, GroupMember.role, count_subq.c.member_count)
            .join(GroupMember, GroupMember.group_id == Group.id)
            .join(count_subq, count_subq.c.group_id == Group.id)
            .where(GroupMember.user_id == current_user.id)
            .order_by(Group.created_at.desc())
        )
        .all()
    )

    if not group_rows:
        return DashboardSummaryResponse(
            primary_currency=current_user.default_currency or "INR",
            total_groups=0,
            admin_groups=0,
            total_expenses_count=0,
            total_group_spending=ZERO,
            total_owed_to_you=ZERO,
            total_you_owe=ZERO,
            net_balance=ZERO,
            groups=[],
            category_spending=[],
            recent_expenses=[],
            recent_activity=[],
        )

    group_ids = [grp.id for grp, _, _ in group_rows]
    admin_groups = sum(1 for _, role, _ in group_rows if role == "admin")

    total_spending = ZERO
    total_owed_to_you = ZERO
    total_you_owe = ZERO
    group_snapshots: List[DashboardGroupSnapshot] = []

    for grp, role, member_count in group_rows:
        ledger = compute_group_ledger(db, grp.id)
        my_entry = next((m for m in ledger.members if m.user_id == current_user.id), None)
        my_net = my_entry.net_balance if my_entry else ZERO

        total_spending += ledger.total_expenses
        if my_net > ZERO:
            total_owed_to_you += my_net
        elif my_net < ZERO:
            total_you_owe += -my_net

        group_snapshots.append(
            DashboardGroupSnapshot(
                group_id=grp.id,
                name=grp.name,
                description=grp.description,
                currency=grp.currency,
                member_count=int(member_count),
                my_role=role,
                total_expenses=ledger.total_expenses,
                my_net_balance=my_net,
            )
        )

    all_expenses = (
        db.query(Expense)
        .options(joinedload(Expense.group), joinedload(Expense.payer))
        .filter(Expense.group_id.in_(group_ids))
        .order_by(Expense.expense_date.desc(), Expense.created_at.desc())
        .all()
    )

    cat_totals: Dict[str, Decimal] = defaultdict(lambda: ZERO)
    cat_counts: Dict[str, int] = defaultdict(int)
    for exp in all_expenses:
        cat_name = exp.category or "Uncategorized"
        cat_totals[cat_name] += exp.amount.quantize(PAISE)
        cat_counts[cat_name] += 1

    category_spending = [
        DashboardCategorySpend(
            category=cat,
            amount=amt.quantize(PAISE),
            expense_count=cat_counts[cat],
        )
        for cat, amt in sorted(cat_totals.items(), key=lambda kv: (-kv[1], kv[0]))
    ]

    recent_expenses = [
        DashboardRecentExpense(
            id=exp.id,
            group_id=exp.group_id,
            group_name=exp.group.name if exp.group else "Group",
            description=exp.description,
            amount=exp.amount.quantize(PAISE),
            currency=exp.currency,
            payer_name=exp.payer.full_name if exp.payer else "Member",
            expense_date=exp.expense_date,
            split_method=exp.split_method,
        )
        for exp in all_expenses[:5]
    ]

    recent_logs = (
        db.query(AuditLog)
        .options(joinedload(AuditLog.actor), joinedload(AuditLog.group))
        .filter(AuditLog.group_id.in_(group_ids))
        .order_by(AuditLog.created_at.desc())
        .limit(6)
        .all()
    )
    recent_activity = [
        DashboardRecentActivity(
            id=row.id,
            group_id=row.group_id,
            group_name=row.group.name if row.group else "Group",
            actor_name=row.actor.full_name if row.actor else "Member",
            entity_type=row.entity_type,
            action=row.action,
            summary=row.summary,
            created_at=row.created_at,
        )
        for row in recent_logs
    ]

    net_balance = (total_owed_to_you - total_you_owe).quantize(PAISE)
    primary_currency = group_rows[0][0].currency if group_rows else (current_user.default_currency or "INR")

    return DashboardSummaryResponse(
        primary_currency=primary_currency,
        total_groups=len(group_rows),
        admin_groups=admin_groups,
        total_expenses_count=len(all_expenses),
        total_group_spending=total_spending.quantize(PAISE),
        total_owed_to_you=total_owed_to_you.quantize(PAISE),
        total_you_owe=total_you_owe.quantize(PAISE),
        net_balance=net_balance,
        groups=group_snapshots,
        category_spending=category_spending,
        recent_expenses=recent_expenses,
        recent_activity=recent_activity,
    )
