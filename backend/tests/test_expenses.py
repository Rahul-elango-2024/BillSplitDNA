from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog
from app.models.expense import Expense, ExpenseSplit
from app.services import expense_service
from tests.test_auth import register_sample_user


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _setup_group_with_members(client: TestClient):
    admin = register_sample_user(client, full_name="Admin Alice", email="admin.e@example.com").json()
    bob = register_sample_user(client, full_name="Member Bob", email="bob.e@example.com").json()
    carol = register_sample_user(
        client, full_name="Member Carol", email="carol.e@example.com"
    ).json()
    outsider = register_sample_user(
        client, full_name="Outsider Dan", email="dan.e@example.com"
    ).json()

    group = client.post(
        "/api/groups",
        json={"name": "Goa Trip", "description": "Beach expenses", "currency": "INR"},
        headers=_auth(admin["access_token"]),
    ).json()
    group_id = group["id"]

    for member in (bob, carol):
        res = client.post(
            f"/api/groups/{group_id}/members",
            json={"email": member["user"]["email"]},
            headers=_auth(admin["access_token"]),
        )
        assert res.status_code == 201

    return group_id, admin, bob, carol, outsider


def test_create_expense_and_validation_rules(client: TestClient, db_session: Session):
    group_id, admin, bob, carol, outsider = _setup_group_with_members(client)

    # Successful creation by Bob (member)
    create_resp = client.post(
        f"/api/groups/{group_id}/expenses",
        json={
            "description": "Seafood Dinner",
            "amount": "1450.50",
            "payer_id": bob["user"]["id"],
            "participant_ids": [admin["user"]["id"], bob["user"]["id"], carol["user"]["id"]],
            "expense_date": "2026-12-01",
            "category": "Food & Dining",
            "notes": "Beach shack bill",
        },
        headers=_auth(bob["access_token"]),
    )
    assert create_resp.status_code == 201, create_resp.text
    exp = create_resp.json()
    assert exp["description"] == "Seafood Dinner"
    assert Decimal(exp["amount"]) == Decimal("1450.50")
    assert exp["currency"] == "INR"
    assert exp["created_by"] == bob["user"]["id"]
    assert exp["payer"]["id"] == bob["user"]["id"]
    assert len(exp["participants"]) == 3
    # Phase 3 stores participants without Phase 4 split amounts
    assert all(Decimal(p["owed_amount"]) == Decimal("0.00") for p in exp["participants"])

    # Audit log recorded
    logs = (
        db_session.query(AuditLog)
        .filter(AuditLog.entity_id == exp["id"], AuditLog.action == "created")
        .all()
    )
    assert len(logs) == 1
    assert str(logs[0].actor_id) == bob["user"]["id"]

    # Reject zero or negative amount
    for bad_amount in ("0", "0.00", "-50.00"):
        bad = client.post(
            f"/api/groups/{group_id}/expenses",
            json={
                "description": "Invalid",
                "amount": bad_amount,
                "payer_id": bob["user"]["id"],
                "participant_ids": [bob["user"]["id"]],
                "expense_date": "2026-12-01",
            },
            headers=_auth(bob["access_token"]),
        )
        assert bad.status_code == 422

    # Reject empty description
    bad_desc = client.post(
        f"/api/groups/{group_id}/expenses",
        json={
            "description": "   ",
            "amount": "100.00",
            "payer_id": bob["user"]["id"],
            "participant_ids": [bob["user"]["id"]],
            "expense_date": "2026-12-01",
        },
        headers=_auth(bob["access_token"]),
    )
    assert bad_desc.status_code == 422

    # Reject invalid payer (outsider)
    bad_payer = client.post(
        f"/api/groups/{group_id}/expenses",
        json={
            "description": "Bad Payer",
            "amount": "100.00",
            "payer_id": outsider["user"]["id"],
            "participant_ids": [bob["user"]["id"]],
            "expense_date": "2026-12-01",
        },
        headers=_auth(bob["access_token"]),
    )
    assert bad_payer.status_code == 400

    # Reject non-member participant
    bad_part = client.post(
        f"/api/groups/{group_id}/expenses",
        json={
            "description": "Bad Participant",
            "amount": "100.00",
            "payer_id": bob["user"]["id"],
            "participant_ids": [bob["user"]["id"], outsider["user"]["id"]],
            "expense_date": "2026-12-01",
        },
        headers=_auth(bob["access_token"]),
    )
    assert bad_part.status_code == 400

    # Reject duplicate participants
    dup_part = client.post(
        f"/api/groups/{group_id}/expenses",
        json={
            "description": "Dup Participant",
            "amount": "100.00",
            "payer_id": bob["user"]["id"],
            "participant_ids": [bob["user"]["id"], bob["user"]["id"]],
            "expense_date": "2026-12-01",
        },
        headers=_auth(bob["access_token"]),
    )
    assert dup_part.status_code == 422

    # Reject invalid date
    bad_date = client.post(
        f"/api/groups/{group_id}/expenses",
        json={
            "description": "Bad Date",
            "amount": "100.00",
            "payer_id": bob["user"]["id"],
            "participant_ids": [bob["user"]["id"]],
            "expense_date": "2026-99-99",
        },
        headers=_auth(bob["access_token"]),
    )
    assert bad_date.status_code == 422

    # Reject non-member access
    outsider_create = client.post(
        f"/api/groups/{group_id}/expenses",
        json={
            "description": "Outsider",
            "amount": "100.00",
            "payer_id": bob["user"]["id"],
            "participant_ids": [bob["user"]["id"]],
            "expense_date": "2026-12-01",
        },
        headers=_auth(outsider["access_token"]),
    )
    assert outsider_create.status_code == 403


def test_list_filter_search_and_details(client: TestClient):
    group_id, admin, bob, carol, outsider = _setup_group_with_members(client)

    payloads = [
        {
            "description": "Airport Cab Ride",
            "amount": "800.00",
            "payer_id": admin["user"]["id"],
            "participant_ids": [admin["user"]["id"], bob["user"]["id"]],
            "expense_date": "2026-12-01",
            "category": "Travel & Transport",
            "notes": "Prepaid taxi",
        },
        {
            "description": "Villa Groceries",
            "amount": "1200.00",
            "payer_id": bob["user"]["id"],
            "participant_ids": [admin["user"]["id"], bob["user"]["id"], carol["user"]["id"]],
            "expense_date": "2026-12-03",
            "category": "Groceries",
            "notes": "Snacks and water",
        },
        {
            "description": "Beach Shack Lunch",
            "amount": "950.00",
            "payer_id": carol["user"]["id"],
            "participant_ids": [bob["user"]["id"], carol["user"]["id"]],
            "expense_date": "2026-12-02",
            "category": "Food & Dining",
            "notes": None,
        },
    ]
    created_ids = []
    for p in payloads:
        res = client.post(
            f"/api/groups/{group_id}/expenses", json=p, headers=_auth(admin["access_token"])
        )
        assert res.status_code == 201
        created_ids.append(res.json()["id"])

    # List newest first by expense_date DESC (Dec 3 -> Dec 2 -> Dec 1)
    list_resp = client.get(
        f"/api/groups/{group_id}/expenses", headers=_auth(bob["access_token"])
    )
    assert list_resp.status_code == 200
    body = list_resp.json()
    assert body["total"] == 3
    assert Decimal(body["total_amount"]) == Decimal("2950.00")
    assert [item["description"] for item in body["items"]] == [
        "Villa Groceries",
        "Beach Shack Lunch",
        "Airport Cab Ride",
    ]

    # Pagination
    paged = client.get(
        f"/api/groups/{group_id}/expenses?page=1&page_size=2",
        headers=_auth(bob["access_token"]),
    ).json()
    assert len(paged["items"]) == 2
    assert paged["total"] == 3

    # Filter by payer, category, date range, and search
    by_payer = client.get(
        f"/api/groups/{group_id}/expenses?payer_id={bob['user']['id']}",
        headers=_auth(admin["access_token"]),
    ).json()
    assert by_payer["total"] == 1
    assert by_payer["items"][0]["description"] == "Villa Groceries"

    by_category = client.get(
        f"/api/groups/{group_id}/expenses?category=Food%20%26%20Dining",
        headers=_auth(admin["access_token"]),
    ).json()
    assert by_category["total"] == 1
    assert by_category["items"][0]["description"] == "Beach Shack Lunch"

    by_date = client.get(
        f"/api/groups/{group_id}/expenses?date_from=2026-12-02&date_to=2026-12-03",
        headers=_auth(admin["access_token"]),
    ).json()
    assert by_date["total"] == 2

    by_search = client.get(
        f"/api/groups/{group_id}/expenses?search=cab",
        headers=_auth(admin["access_token"]),
    ).json()
    assert by_search["total"] == 1
    assert by_search["items"][0]["description"] == "Airport Cab Ride"

    # Details endpoint & outsider block
    detail = client.get(
        f"/api/groups/{group_id}/expenses/{created_ids[0]}",
        headers=_auth(carol["access_token"]),
    )
    assert detail.status_code == 200
    assert detail.json()["notes"] == "Prepaid taxi"

    outsider_list = client.get(
        f"/api/groups/{group_id}/expenses", headers=_auth(outsider["access_token"])
    )
    assert outsider_list.status_code == 403


def test_edit_delete_permissions_and_audit_logs(client: TestClient, db_session: Session):
    group_id, admin, bob, carol, _ = _setup_group_with_members(client)

    # Bob creates an expense
    exp = client.post(
        f"/api/groups/{group_id}/expenses",
        json={
            "description": "Scooter Rental",
            "amount": "600.00",
            "payer_id": bob["user"]["id"],
            "participant_ids": [bob["user"]["id"], carol["user"]["id"]],
            "expense_date": "2026-12-02",
            "category": "Travel & Transport",
            "notes": "Day 1",
        },
        headers=_auth(bob["access_token"]),
    ).json()
    exp_id = exp["id"]

    # Unauthorized member (Carol) cannot edit or delete
    carol_edit = client.put(
        f"/api/groups/{group_id}/expenses/{exp_id}",
        json={
            "description": "Tampered",
            "amount": "999.00",
            "payer_id": carol["user"]["id"],
            "participant_ids": [carol["user"]["id"]],
            "expense_date": "2026-12-02",
        },
        headers=_auth(carol["access_token"]),
    )
    assert carol_edit.status_code == 403

    carol_delete = client.delete(
        f"/api/groups/{group_id}/expenses/{exp_id}",
        headers=_auth(carol["access_token"]),
    )
    assert carol_delete.status_code == 403

    # Creator (Bob) can edit
    bob_edit = client.put(
        f"/api/groups/{group_id}/expenses/{exp_id}",
        json={
            "description": "Scooter Rental + Fuel",
            "amount": "750.00",
            "currency": "INR",
            "payer_id": bob["user"]["id"],
            "participant_ids": [admin["user"]["id"], bob["user"]["id"], carol["user"]["id"]],
            "expense_date": "2026-12-02",
            "category": "Travel & Transport",
            "notes": "Updated with petrol",
        },
        headers=_auth(bob["access_token"]),
    )
    assert bob_edit.status_code == 200
    assert Decimal(bob_edit.json()["amount"]) == Decimal("750.00")
    assert len(bob_edit.json()["participants"]) == 3

    # Admin (Alice) can edit Bob's expense
    admin_edit = client.put(
        f"/api/groups/{group_id}/expenses/{exp_id}",
        json={
            "description": "Scooter Rental Final",
            "amount": "780.00",
            "currency": "INR",
            "payer_id": admin["user"]["id"],
            "participant_ids": [admin["user"]["id"], bob["user"]["id"]],
            "expense_date": "2026-12-02",
            "category": "Travel & Transport",
            "notes": "Settled fuel receipt",
        },
        headers=_auth(admin["access_token"]),
    )
    assert admin_edit.status_code == 200
    assert admin_edit.json()["description"] == "Scooter Rental Final"
    assert len(admin_edit.json()["participants"]) == 2

    # Admin can delete expense and splits are removed without orphans
    admin_del = client.delete(
        f"/api/groups/{group_id}/expenses/{exp_id}",
        headers=_auth(admin["access_token"]),
    )
    assert admin_del.status_code == 200

    assert db_session.query(Expense).filter(Expense.id == exp_id).first() is None
    assert db_session.query(ExpenseSplit).filter(ExpenseSplit.expense_id == exp_id).all() == []

    # Audit logs contain created, updated (x2), deleted
    actions = [
        row.action
        for row in db_session.query(AuditLog)
        .filter(AuditLog.entity_id == exp_id)
        .order_by(AuditLog.created_at.asc())
        .all()
    ]
    assert actions == ["created", "updated", "updated", "deleted"]


def test_transaction_rollback_on_failure(
    client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
):
    group_id, admin, bob, _, _ = _setup_group_with_members(client)

    def broken_audit(*args, **kwargs):
        raise RuntimeError("Simulated audit write failure")

    monkeypatch.setattr(expense_service, "record_audit_log", broken_audit)

    with pytest.raises(RuntimeError, match="Simulated audit write failure"):
        client.post(
            f"/api/groups/{group_id}/expenses",
            json={
                "description": "Should Rollback",
                "amount": "500.00",
                "payer_id": admin["user"]["id"],
                "participant_ids": [admin["user"]["id"], bob["user"]["id"]],
                "expense_date": "2026-12-04",
            },
            headers=_auth(admin["access_token"]),
        )

    assert db_session.query(Expense).count() == 0
    assert db_session.query(ExpenseSplit).count() == 0


def test_creator_can_delete_and_cross_group_expense_listing(client: TestClient):
    group_id, admin, bob, _, outsider = _setup_group_with_members(client)

    exp = client.post(
        f"/api/groups/{group_id}/expenses",
        json={
            "description": "Train Tickets",
            "amount": "450.00",
            "payer_id": bob["user"]["id"],
            "participant_ids": [admin["user"]["id"], bob["user"]["id"]],
            "expense_date": "2026-12-05",
            "category": "Travel & Transport",
        },
        headers=_auth(bob["access_token"]),
    ).json()

    bob_feed = client.get("/api/expenses", headers=_auth(bob["access_token"]))
    assert bob_feed.status_code == 200
    assert bob_feed.json()["total"] == 1

    outsider_group_filter = client.get(
        f"/api/expenses?group_id={group_id}", headers=_auth(outsider["access_token"])
    )
    assert outsider_group_filter.status_code == 403

    creator_del = client.delete(
        f"/api/groups/{group_id}/expenses/{exp['id']}", headers=_auth(bob["access_token"])
    )
    assert creator_del.status_code == 200
