import uuid
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.expense import ExpenseSplit
from app.services import splitting_service
from app.services.splitting_service import (
    SplitValidationError,
    calculate_equal_split,
    calculate_exact_split,
    calculate_percentage_split,
    calculate_share_split,
)
from tests.test_auth import register_sample_user


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _setup_expense(client: TestClient, amount: str = "1000.00"):
    admin = register_sample_user(client, full_name="Rahul", email="rahul.s@example.com").json()
    arjun = register_sample_user(client, full_name="Arjun", email="arjun.s@example.com").json()
    karthik = register_sample_user(
        client, full_name="Karthik", email="karthik.s@example.com"
    ).json()
    outsider = register_sample_user(
        client, full_name="Outsider", email="outsider.s@example.com"
    ).json()

    group_id = client.post(
        "/api/groups",
        json={"name": "Split Group", "currency": "INR"},
        headers=_auth(admin["access_token"]),
    ).json()["id"]

    for member in (arjun, karthik):
        res = client.post(
            f"/api/groups/{group_id}/members",
            json={"email": member["user"]["email"]},
            headers=_auth(admin["access_token"]),
        )
        assert res.status_code == 201

    expense = client.post(
        f"/api/groups/{group_id}/expenses",
        json={
            "description": "Group Dinner",
            "amount": amount,
            "currency": "INR",
            "payer_id": arjun["user"]["id"],
            "participant_ids": [
                admin["user"]["id"],
                arjun["user"]["id"],
                karthik["user"]["id"],
            ],
            "expense_date": "2026-12-05",
            "category": "Food & Dining",
        },
        headers=_auth(arjun["access_token"]),
    ).json()

    return group_id, expense["id"], admin, arjun, karthik, outsider


# --- Pure Decimal Calculation Unit Tests ---


def test_equal_split_unit():
    u1, u2, u3 = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()

    even = calculate_equal_split(Decimal("1200.00"), [u1, u2, u3])
    assert [a.owed_amount for a in even] == [
        Decimal("400.00"),
        Decimal("400.00"),
        Decimal("400.00"),
    ]

    uneven = calculate_equal_split(Decimal("1000.00"), [u1, u2, u3])
    assert [a.owed_amount for a in uneven] == [
        Decimal("333.34"),
        Decimal("333.33"),
        Decimal("333.33"),
    ]
    assert sum(a.owed_amount for a in uneven) == Decimal("1000.00")

    single = calculate_equal_split(Decimal("500.00"), [u1])
    assert [a.owed_amount for a in single] == [Decimal("500.00")]

    with pytest.raises(SplitValidationError):
        calculate_equal_split(Decimal("100.00"), [])


def test_exact_split_unit():
    u1, u2, u3 = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()

    ok = calculate_exact_split(
        Decimal("1000.00"),
        [(u1, Decimal("500.00")), (u2, Decimal("300.00")), (u3, Decimal("200.00"))],
    )
    assert sum(a.owed_amount for a in ok) == Decimal("1000.00")

    with pytest.raises(SplitValidationError):
        calculate_exact_split(Decimal("1000.00"), [(u1, Decimal("400.00")), (u2, Decimal("500.00"))])

    with pytest.raises(SplitValidationError):
        calculate_exact_split(Decimal("1000.00"), [(u1, Decimal("700.00")), (u2, Decimal("400.00"))])

    with pytest.raises(SplitValidationError):
        calculate_exact_split(Decimal("1000.00"), [(u1, Decimal("-10.00")), (u2, Decimal("1010.00"))])

    with pytest.raises(SplitValidationError):
        calculate_exact_split(Decimal("100.00"), [(u1, Decimal("33.333")), (u2, Decimal("66.667"))])

    with pytest.raises(SplitValidationError):
        calculate_exact_split(Decimal("100.00"), [(u1, Decimal("50.00")), (u1, Decimal("50.00"))])


def test_percentage_split_unit():
    u1, u2, u3 = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()

    ok = calculate_percentage_split(
        Decimal("2000.00"),
        [(u1, Decimal("50")), (u2, Decimal("30")), (u3, Decimal("20"))],
    )
    assert [a.owed_amount for a in ok] == [
        Decimal("1000.00"),
        Decimal("600.00"),
        Decimal("400.00"),
    ]

    # Decimal rounding reconciliation
    rounded = calculate_percentage_split(
        Decimal("100.00"),
        [(u1, Decimal("33.33")), (u2, Decimal("33.33")), (u3, Decimal("33.34"))],
    )
    assert sum(a.owed_amount for a in rounded) == Decimal("100.00")

    # Remainder distribution when percentages yield fractional paise (1000.00 * 33.333% etc.)
    frac_paise = calculate_percentage_split(
        Decimal("100.00"),
        [(u1, Decimal("33.3333")), (u2, Decimal("33.3333")), (u3, Decimal("33.3334"))],
    )
    assert sum(a.owed_amount for a in frac_paise) == Decimal("100.00")

    with pytest.raises(SplitValidationError):
        calculate_percentage_split(Decimal("100.00"), [(u1, Decimal("50")), (u2, Decimal("40"))])

    with pytest.raises(SplitValidationError):
        calculate_percentage_split(Decimal("100.00"), [(u1, Decimal("60")), (u2, Decimal("50"))])

    with pytest.raises(SplitValidationError):
        calculate_percentage_split(Decimal("100.00"), [(u1, Decimal("-10")), (u2, Decimal("110"))])


def test_share_split_unit():
    u1, u2, u3 = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()

    ok = calculate_share_split(
        Decimal("1200.00"),
        [(u1, Decimal("1")), (u2, Decimal("2")), (u3, Decimal("3"))],
    )
    assert [a.owed_amount for a in ok] == [
        Decimal("200.00"),
        Decimal("400.00"),
        Decimal("600.00"),
    ]

    # Unequal shares with Largest Remainder rounding: 1/3 and 2/3 of 10.00 -> 3.33 and 6.67
    uneven = calculate_share_split(
        Decimal("10.00"),
        [(u1, Decimal("1")), (u2, Decimal("2"))],
    )
    assert [a.owed_amount for a in uneven] == [Decimal("3.33"), Decimal("6.67")]

    # Decimal share units
    dec_shares = calculate_share_split(
        Decimal("400.00"),
        [(u1, Decimal("1.5")), (u2, Decimal("2.5"))],
    )
    assert [a.owed_amount for a in dec_shares] == [Decimal("150.00"), Decimal("250.00")]

    with pytest.raises(SplitValidationError):
        calculate_share_split(Decimal("100.00"), [(u1, Decimal("0")), (u2, Decimal("1"))])

    with pytest.raises(SplitValidationError):
        calculate_share_split(Decimal("100.00"), [(u1, Decimal("-2")), (u2, Decimal("3"))])


# --- API, Authorization, Persistence & Rollback Tests ---


def test_split_api_all_methods_and_reconciliation(client: TestClient, db_session: Session):
    group_id, expense_id, admin, arjun, karthik, _ = _setup_expense(client, amount="1000.00")
    u_r, u_a, u_k = admin["user"]["id"], arjun["user"]["id"], karthik["user"]["id"]

    # Initially unreconciled placeholder (owed_amount=0.00 from Phase 3)
    initial = client.get(
        f"/api/groups/{group_id}/expenses/{expense_id}/split",
        headers=_auth(karthik["access_token"]),
    )
    assert initial.status_code == 200
    assert initial.json()["is_reconciled"] is False
    assert Decimal(initial.json()["remaining_amount"]) == Decimal("1000.00")

    # 1. Equal split by creator (Arjun)
    eq_resp = client.post(
        f"/api/groups/{group_id}/expenses/{expense_id}/split",
        json={"split_method": "equal", "participant_ids": [u_r, u_a, u_k]},
        headers=_auth(arjun["access_token"]),
    )
    assert eq_resp.status_code == 200, eq_resp.text
    eq_data = eq_resp.json()
    assert eq_data["split_method"] == "equal"
    assert eq_data["is_reconciled"] is True
    assert Decimal(eq_data["total_allocated"]) == Decimal("1000.00")
    assert Decimal(eq_data["remaining_amount"]) == Decimal("0.00")
    by_user = {a["user_id"]: Decimal(a["owed_amount"]) for a in eq_data["allocations"]}
    assert by_user == {
        u_r: Decimal("333.34"),
        u_a: Decimal("333.33"),
        u_k: Decimal("333.33"),
    }

    # 2. Replace with Exact split (by group admin Rahul)
    ex_resp = client.post(
        f"/api/groups/{group_id}/expenses/{expense_id}/split",
        json={
            "split_method": "exact",
            "allocations": [
                {"user_id": u_r, "amount": "500.00"},
                {"user_id": u_a, "amount": "300.00"},
                {"user_id": u_k, "amount": "200.00"},
            ],
        },
        headers=_auth(admin["access_token"]),
    )
    assert ex_resp.status_code == 200
    assert ex_resp.json()["split_method"] == "exact"
    assert db_session.query(ExpenseSplit).filter(ExpenseSplit.expense_id == expense_id).count() == 3

    # 3. Replace with Percentage split (reducing to 2 participants leaves zero orphan rows for 3rd)
    pct_resp = client.post(
        f"/api/groups/{group_id}/expenses/{expense_id}/split",
        json={
            "split_method": "percentage",
            "allocations": [
                {"user_id": u_r, "percentage": "75"},
                {"user_id": u_a, "percentage": "25"},
            ],
        },
        headers=_auth(admin["access_token"]),
    )
    assert pct_resp.status_code == 200
    pct_data = pct_resp.json()
    assert pct_data["participant_count"] == 2
    assert db_session.query(ExpenseSplit).filter(ExpenseSplit.expense_id == expense_id).count() == 2
    pct_map = {a["user_id"]: Decimal(a["owed_amount"]) for a in pct_data["allocations"]}
    assert pct_map == {u_r: Decimal("750.00"), u_a: Decimal("250.00")}

    # 4. Replace with Share-based split
    sh_resp = client.post(
        f"/api/groups/{group_id}/expenses/{expense_id}/split",
        json={
            "split_method": "shares",
            "allocations": [
                {"user_id": u_r, "shares": "1"},
                {"user_id": u_a, "shares": "1"},
                {"user_id": u_k, "shares": "2"},
            ],
        },
        headers=_auth(arjun["access_token"]),
    )
    assert sh_resp.status_code == 200
    sh_map = {a["user_id"]: Decimal(a["owed_amount"]) for a in sh_resp.json()["allocations"]}
    assert sh_map == {u_r: Decimal("250.00"), u_a: Decimal("250.00"), u_k: Decimal("500.00")}

    # Reload via GET /split confirms persistence
    reloaded = client.get(
        f"/api/groups/{group_id}/expenses/{expense_id}/split",
        headers=_auth(karthik["access_token"]),
    )
    assert reloaded.status_code == 200
    assert reloaded.json()["split_method"] == "shares"
    assert reloaded.json()["is_reconciled"] is True


def test_split_authorization_and_validation_errors(client: TestClient):
    group_id, expense_id, admin, arjun, karthik, outsider = _setup_expense(client, amount="1000.00")
    u_r, u_a, u_k, u_out = (
        admin["user"]["id"],
        arjun["user"]["id"],
        karthik["user"]["id"],
        outsider["user"]["id"],
    )

    # Unauthenticated
    assert (
        client.get(f"/api/groups/{group_id}/expenses/{expense_id}/split").status_code == 401
    )

    # Outsider cannot read or modify
    assert (
        client.get(
            f"/api/groups/{group_id}/expenses/{expense_id}/split",
            headers=_auth(outsider["access_token"]),
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/groups/{group_id}/expenses/{expense_id}/split",
            json={"split_method": "equal", "participant_ids": [u_r, u_a]},
            headers=_auth(outsider["access_token"]),
        ).status_code
        == 403
    )

    # Non-creator, non-admin group member (Karthik) cannot modify split
    assert (
        client.post(
            f"/api/groups/{group_id}/expenses/{expense_id}/split",
            json={"split_method": "equal", "participant_ids": [u_r, u_a, u_k]},
            headers=_auth(karthik["access_token"]),
        ).status_code
        == 403
    )

    # Non-member participant rejected
    assert (
        client.post(
            f"/api/groups/{group_id}/expenses/{expense_id}/split",
            json={"split_method": "equal", "participant_ids": [u_r, u_out]},
            headers=_auth(admin["access_token"]),
        ).status_code
        == 400
    )

    # Invalid exact sum rejected
    assert (
        client.post(
            f"/api/groups/{group_id}/expenses/{expense_id}/split",
            json={
                "split_method": "exact",
                "allocations": [
                    {"user_id": u_r, "amount": "500.00"},
                    {"user_id": u_a, "amount": "400.00"},
                ],
            },
            headers=_auth(admin["access_token"]),
        ).status_code
        == 422
    )

    # Deleted / nonexistent expense rejected
    assert (
        client.post(
            f"/api/groups/{group_id}/expenses/{uuid.uuid4()}/split",
            json={"split_method": "equal", "participant_ids": [u_r]},
            headers=_auth(admin["access_token"]),
        ).status_code
        == 404
    )


def test_split_transaction_rollback_preserves_existing_allocations(
    client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
):
    group_id, expense_id, admin, arjun, karthik, _ = _setup_expense(client, amount="900.00")
    u_r, u_a, u_k = admin["user"]["id"], arjun["user"]["id"], karthik["user"]["id"]

    # First save valid equal split
    ok = client.post(
        f"/api/groups/{group_id}/expenses/{expense_id}/split",
        json={"split_method": "equal", "participant_ids": [u_r, u_a, u_k]},
        headers=_auth(admin["access_token"]),
    )
    assert ok.status_code == 200

    # Simulate DB failure during audit log write on a subsequent update
    def broken_audit(*args, **kwargs):
        raise RuntimeError("Simulated split audit failure")

    monkeypatch.setattr(splitting_service, "record_audit_log", broken_audit)

    with pytest.raises(RuntimeError, match="Simulated split audit failure"):
        client.post(
            f"/api/groups/{group_id}/expenses/{expense_id}/split",
            json={
                "split_method": "exact",
                "allocations": [
                    {"user_id": u_r, "amount": "900.00"},
                ],
            },
            headers=_auth(admin["access_token"]),
        )

    # Original 3 equal allocations must remain intact after rollback
    db_session.expire_all()
    rows = db_session.query(ExpenseSplit).filter(ExpenseSplit.expense_id == expense_id).all()
    assert len(rows) == 3
    assert all(row.owed_amount == Decimal("300.00") for row in rows)
