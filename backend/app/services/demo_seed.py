"""
Idempotent Demo Data Seeder for BillSplitDNA (Development & College Demonstration Only).

Security Notice:
    The predefined demo credentials are intended solely for local development and
    educational demonstrations. Disable or remove the demo account and rotate or
    change its password before any public or production deployment.
"""

import argparse
from datetime import date, timedelta
from decimal import Decimal
from typing import Dict

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.models.expense import Expense
from app.models.group import Group, GroupMember
from app.models.user import User
from app.schemas.auth import RegisterRequest
from app.schemas.expense import ExpenseCreateRequest
from app.schemas.group import AddMemberRequest, GroupCreateRequest
from app.schemas.settlement import SettlementCreateRequest
from app.schemas.split import SplitSaveRequest
from app.services.auth_service import register_user
from app.services.expense_service import create_expense
from app.services.group_service import add_group_member, create_group
from app.services.settlement_service import complete_settlement, record_settlement
from app.services.splitting_service import apply_expense_split

DEMO_EMAIL = "demo@billsplitdna.com"
DEMO_PASSWORD = "BillSplit@123"
DEMO_GROUP_NAME = "BillSplitDNA Demo Group"

DEMO_USERS = [
    ("Demo User", DEMO_EMAIL, "INR"),
    ("Rahul Sharma", "rahul.demo@billsplitdna.com", "INR"),
    ("Arjun Mehta", "arjun.demo@billsplitdna.com", "INR"),
    ("Karthik Nair", "karthik.demo@billsplitdna.com", "INR"),
]


def _get_or_create_demo_user(
    db: Session, *, full_name: str, email: str, currency: str
) -> User:
    existing = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
    if existing is not None:
        return existing

    # Uses existing registration service + bcrypt hashing; never stores plaintext passwords.
    auth_res = register_user(
        db,
        RegisterRequest(
            full_name=full_name,
            email=email,
            password=DEMO_PASSWORD,
            confirm_password=DEMO_PASSWORD,
            default_currency=currency,
        ),
    )
    user = db.get(User, auth_res.user.id)
    assert user is not None
    return user


def seed_demo_data(db: Session) -> Dict[str, object]:
    """
    Idempotently seed the predefined demo user, sample co-members, and
    'BillSplitDNA Demo Group' with expenses covering all 4 split methods.
    """
    users_by_email: Dict[str, User] = {}
    for full_name, email, currency in DEMO_USERS:
        users_by_email[email] = _get_or_create_demo_user(
            db, full_name=full_name, email=email, currency=currency
        )

    demo_user = users_by_email[DEMO_EMAIL]
    rahul = users_by_email["rahul.demo@billsplitdna.com"]
    arjun = users_by_email["arjun.demo@billsplitdna.com"]
    karthik = users_by_email["karthik.demo@billsplitdna.com"]

    existing_group = (
        db.query(Group)
        .join(GroupMember, GroupMember.group_id == Group.id)
        .filter(Group.name == DEMO_GROUP_NAME, GroupMember.user_id == demo_user.id)
        .first()
    )
    if existing_group is not None:
        return {
            "seeded": False,
            "reason": "Demo group already exists",
            "group_id": str(existing_group.id),
            "demo_user_id": str(demo_user.id),
        }

    group_detail = create_group(
        db,
        demo_user,
        GroupCreateRequest(
            name=DEMO_GROUP_NAME,
            description="Sample multi-member trip & dining ledger showcasing Equal, Exact, Percentage, and Share splits.",
            currency="INR",
        ),
    )
    group_id = group_detail.id

    for co_member in (rahul, arjun, karthik):
        add_group_member(db, group_id, demo_user, AddMemberRequest(email=co_member.email))

    all_ids = [demo_user.id, rahul.id, arjun.id, karthik.id]
    today = date.today()

    # 1. Equal split: Demo User pays 6000.00 -> 1500.00 each
    exp1 = create_expense(
        db,
        group_id,
        demo_user,
        ExpenseCreateRequest(
            description="Coorg Villa Stay (Weekend)",
            amount=Decimal("6000.00"),
            currency="INR",
            payer_id=demo_user.id,
            participant_ids=all_ids,
            expense_date=today - timedelta(days=4),
            category="Accommodation",
            notes="2-night homestay booking split equally",
        ),
    )
    apply_expense_split(
        db,
        group_id,
        exp1.id,
        demo_user,
        SplitSaveRequest(split_method="equal", participant_ids=all_ids),
    )

    # 2. Exact Amount split: Rahul pays 1200.00 -> Demo 450, Rahul 350, Arjun 400
    exp2 = create_expense(
        db,
        group_id,
        rahul,
        ExpenseCreateRequest(
            description="Highway Cab & Fastag Tolls",
            amount=Decimal("1200.00"),
            currency="INR",
            payer_id=rahul.id,
            participant_ids=[demo_user.id, rahul.id, arjun.id],
            expense_date=today - timedelta(days=3),
            category="Travel & Transport",
            notes="Exact fare by drop-off leg",
        ),
    )
    apply_expense_split(
        db,
        group_id,
        exp2.id,
        rahul,
        SplitSaveRequest(
            split_method="exact",
            allocations=[
                {"user_id": demo_user.id, "amount": "450.00"},
                {"user_id": rahul.id, "amount": "350.00"},
                {"user_id": arjun.id, "amount": "400.00"},
            ],
        ),
    )

    # 3. Percentage split: Arjun pays 2000.00 -> Demo 40%, Rahul 30%, Arjun 20%, Karthik 10%
    exp3 = create_expense(
        db,
        group_id,
        arjun,
        ExpenseCreateRequest(
            description="Coastal Dinner & Beverages",
            amount=Decimal("2000.00"),
            currency="INR",
            payer_id=arjun.id,
            participant_ids=all_ids,
            expense_date=today - timedelta(days=2),
            category="Food & Dining",
            notes="Percentage split based on orders",
        ),
    )
    apply_expense_split(
        db,
        group_id,
        exp3.id,
        arjun,
        SplitSaveRequest(
            split_method="percentage",
            allocations=[
                {"user_id": demo_user.id, "percentage": "40"},
                {"user_id": rahul.id, "percentage": "30"},
                {"user_id": arjun.id, "percentage": "20"},
                {"user_id": karthik.id, "percentage": "10"},
            ],
        ),
    )

    # 4. Share-based split: Karthik pays 1800.00 -> shares 2:1:2:1 (600, 300, 600, 300)
    exp4 = create_expense(
        db,
        group_id,
        karthik,
        ExpenseCreateRequest(
            description="Groceries & Breakfast Supplies",
            amount=Decimal("1800.00"),
            currency="INR",
            payer_id=karthik.id,
            participant_ids=all_ids,
            expense_date=today - timedelta(days=1),
            category="Groceries",
            notes="Weighted share-based split",
        ),
    )
    apply_expense_split(
        db,
        group_id,
        exp4.id,
        karthik,
        SplitSaveRequest(
            split_method="shares",
            allocations=[
                {"user_id": demo_user.id, "shares": "2"},
                {"user_id": rahul.id, "shares": "1"},
                {"user_id": arjun.id, "shares": "2"},
                {"user_id": karthik.id, "shares": "1"},
            ],
        ),
    )

    # Record & complete one partial repayment so Settlement History and Balances are live
    stl = record_settlement(
        db,
        group_id,
        arjun,
        SettlementCreateRequest(
            from_user_id=arjun.id,
            to_user_id=demo_user.id,
            amount=Decimal("500.00"),
            notes="Partial trip repayment",
        ),
    )
    complete_settlement(db, group_id, stl.id, arjun)

    return {
        "seeded": True,
        "group_id": str(group_id),
        "demo_user_id": str(demo_user.id),
        "expense_count": 4,
    }


def reset_demo_data(db: Session) -> Dict[str, object]:
    """
    Safely remove ONLY the demo group and demo users, then re-seed cleanly.
    Never modifies or deletes non-demo user accounts or groups.
    """
    demo_emails = [email for _, email, _ in DEMO_USERS]
    demo_users = db.execute(select(User).where(User.email.in_(demo_emails))).scalars().all()
    demo_user_ids = [u.id for u in demo_users]

    if demo_user_ids:
        demo_groups = (
            db.execute(
                select(Group).where(
                    Group.name == DEMO_GROUP_NAME,
                    Group.created_by.in_(demo_user_ids),
                )
            )
            .scalars()
            .all()
        )
        for grp in demo_groups:
            db.delete(grp)
        db.flush()

        # Remove any expenses created by demo users in case other demo groups were left over
        for uid in demo_user_ids:
            remaining_groups = db.execute(select(Group).where(Group.created_by == uid)).scalars().all()
            for grp in remaining_groups:
                db.delete(grp)
        db.flush()

        # Delete demo users only if they are not referenced by non-demo groups
        for u in demo_users:
            has_external_expenses = (
                db.query(Expense)
                .filter((Expense.paid_by == u.id) | (Expense.created_by == u.id))
                .first()
            )
            if has_external_expenses is None:
                db.execute(delete(User).where(User.id == u.id))
        db.commit()

    return seed_demo_data(db)


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed or reset BillSplitDNA demo data.")
    parser.add_argument(
        "--reset",
        action="store_true",
        help="Safely remove only demo group/users and re-seed fresh demo data.",
    )
    args = parser.parse_args()

    with SessionLocal() as db:
        result = reset_demo_data(db) if args.reset else seed_demo_data(db)
        print("Demo seed result:", result)


if __name__ == "__main__":
    main()
