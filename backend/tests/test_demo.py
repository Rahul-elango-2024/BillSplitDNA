from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.expense import Expense
from app.models.group import Group
from app.models.user import User
from app.services.demo_seed import (
    DEMO_EMAIL,
    DEMO_GROUP_NAME,
    DEMO_PASSWORD,
    reset_demo_data,
    seed_demo_data,
)
from tests.test_auth import register_sample_user


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_demo_seeding_idempotent_login_and_live_calculations(
    client: TestClient, db_session: Session
):
    # Create an unrelated regular user & group first to ensure seeding never overwrites existing data
    regular = register_sample_user(
        client, full_name="Existing User", email="existing.user@example.com"
    ).json()
    existing_group = client.post(
        "/api/groups",
        json={"name": "Personal User Group", "currency": "INR"},
        headers=_auth(regular["access_token"]),
    ).json()

    # First seed
    res1 = seed_demo_data(db_session)
    assert res1["seeded"] is True

    # Second seed must be idempotent (no duplicate users, groups, or expenses)
    res2 = seed_demo_data(db_session)
    assert res2["seeded"] is False
    assert db_session.query(User).filter(User.email == DEMO_EMAIL).count() == 1
    assert db_session.query(Group).filter(Group.name == DEMO_GROUP_NAME).count() == 1
    demo_group = db_session.query(Group).filter(Group.name == DEMO_GROUP_NAME).one()
    assert db_session.query(Expense).filter(Expense.group_id == demo_group.id).count() == 4

    # Verify bcrypt hashed password is stored, never plaintext
    demo_user = db_session.query(User).filter(User.email == DEMO_EMAIL).one()
    assert demo_user.password_hash != DEMO_PASSWORD
    assert demo_user.password_hash.startswith("$2")

    # Authenticate through real /api/auth/login API
    login_resp = client.post(
        "/api/auth/login",
        json={"email": DEMO_EMAIL, "password": DEMO_PASSWORD},
    )
    assert login_resp.status_code == 200
    body = login_resp.json()
    assert "password_hash" not in body["user"]
    demo_token = body["access_token"]

    # Demo user sees BillSplitDNA Demo Group with all 4 split methods & live balances/debts
    groups = client.get("/api/groups", headers=_auth(demo_token)).json()
    assert len(groups) == 1
    assert groups[0]["name"] == DEMO_GROUP_NAME
    assert groups[0]["member_count"] == 4

    expenses = client.get(
        f"/api/groups/{demo_group.id}/expenses", headers=_auth(demo_token)
    ).json()
    split_methods = {e["split_method"] for e in expenses["items"]}
    assert split_methods == {"equal", "exact", "percentage", "shares"}

    balances = client.get(
        f"/api/groups/{demo_group.id}/balances", headers=_auth(demo_token)
    ).json()
    assert balances["is_reconciled"] is True
    assert Decimal(balances["net_balance_sum"]) == Decimal("0.00")

    debts = client.get(
        f"/api/groups/{demo_group.id}/debts", headers=_auth(demo_token)
    ).json()
    assert Decimal(debts["total_outstanding_debt"]) == Decimal("2150.00")
    assert len(debts["suggestions"]) >= 1

    # Access permission checks: non-member cannot access demo group, demo user cannot access regular user's group
    outsider_on_demo = client.get(
        f"/api/groups/{demo_group.id}", headers=_auth(regular["access_token"])
    )
    assert outsider_on_demo.status_code == 403

    demo_on_regular = client.get(
        f"/api/groups/{existing_group['id']}", headers=_auth(demo_token)
    )
    assert demo_on_regular.status_code == 403

    # Safe reset re-seeds demo data while preserving existing non-demo user & group
    reset_res = reset_demo_data(db_session)
    assert reset_res["seeded"] is True
    assert db_session.query(User).filter(User.email == "existing.user@example.com").count() == 1
    assert db_session.query(Group).filter(Group.id == existing_group["id"]).count() == 1
