import uuid
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog
from app.models.settlement import Settlement
from app.services import settlement_service
from app.services.settlement_service import SettlementValidationError, simplify_debts
from tests.test_auth import register_sample_user


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _create_group_users(client: TestClient, names: list[str], prefix: str):
    users = []
    for name in names:
        reg = register_sample_user(
            client,
            full_name=name,
            email=f"{name.lower()}.{prefix}@example.com",
        ).json()
        users.append(reg)

    group_id = client.post(
        "/api/groups",
        json={"name": f"Settlement Group {prefix}", "currency": "INR"},
        headers=_auth(users[0]["access_token"]),
    ).json()["id"]

    for u in users[1:]:
        res = client.post(
            f"/api/groups/{group_id}/members",
            json={"email": u["user"]["email"]},
            headers=_auth(users[0]["access_token"]),
        )
        assert res.status_code == 201

    return group_id, users


def _add_and_split_expense(
    client: TestClient,
    *,
    group_id: str,
    token: str,
    description: str,
    amount: str,
    payer_id: str,
    participant_ids: list[str],
    split_payload: dict | None = None,
):
    exp = client.post(
        f"/api/groups/{group_id}/expenses",
        json={
            "description": description,
            "amount": amount,
            "currency": "INR",
            "payer_id": payer_id,
            "participant_ids": participant_ids,
            "expense_date": "2026-12-05",
            "category": "Food & Dining",
        },
        headers=_auth(token),
    )
    assert exp.status_code == 201, exp.text
    exp_id = exp.json()["id"]

    split_req = split_payload or {
        "split_method": "equal",
        "participant_ids": participant_ids,
    }
    sp = client.post(
        f"/api/groups/{group_id}/expenses/{exp_id}/split",
        json=split_req,
        headers=_auth(token),
    )
    assert sp.status_code == 200, sp.text
    return exp_id


# --- Unit Tests for Greedy Debt Simplification ---


def test_simplify_debts_unit_cases():
    u1, u2, u3, u4 = uuid.uuid4(), uuid.uuid4(), uuid.uuid4(), uuid.uuid4()

    # Zero balances -> no transfers
    assert simplify_debts({u1: Decimal("0.00"), u2: Decimal("0.00")}) == []

    # 1 debtor and 1 creditor
    one = simplify_debts({u1: Decimal("500.00"), u2: Decimal("-500.00")})
    assert len(one) == 1
    assert one[0].from_user_id == u2 and one[0].to_user_id == u1 and one[0].amount == Decimal("500.00")

    # Multiple debtors & creditors with paise remainders
    multi = simplify_debts(
        {
            u1: Decimal("333.34"),
            u2: Decimal("166.66"),
            u3: Decimal("-200.00"),
            u4: Decimal("-300.00"),
        }
    )
    assert all(t.from_user_id != t.to_user_id for t in multi)
    assert all(t.amount > Decimal("0.00") for t in multi)
    assert sum(t.amount for t in multi) == Decimal("500.00")

    # Unreconciled input must fail loudly
    with pytest.raises(SettlementValidationError):
        simplify_debts({u1: Decimal("100.00"), u2: Decimal("-99.99")})


# --- Balance Engine Tests ---


def test_balance_calculations_mixed_splits_unsplit_deleted_and_empty(client: TestClient):
    # Empty group (only creator)
    admin = register_sample_user(client, full_name="Solo", email="solo.b@example.com").json()
    empty_gid = client.post(
        "/api/groups", json={"name": "Empty", "currency": "INR"}, headers=_auth(admin["access_token"])
    ).json()["id"]
    empty_bal = client.get(f"/api/groups/{empty_gid}/balances", headers=_auth(admin["access_token"])).json()
    assert Decimal(empty_bal["total_group_expenses"]) == Decimal("0.00")
    assert empty_bal["is_reconciled"] is True

    # 3-member group with mixed split methods + unsplit + deleted expense
    group_id, users = _create_group_users(client, ["Alice", "Bob", "Carol"], "b1")
    u_a, u_b, u_c = [u["user"]["id"] for u in users]
    t_a = users[0]["access_token"]

    # Equal 900 paid by Alice -> A:+600, B:-300, C:-300
    _add_and_split_expense(
        client,
        group_id=group_id,
        token=t_a,
        description="Hotel",
        amount="900.00",
        payer_id=u_a,
        participant_ids=[u_a, u_b, u_c],
    )

    # Exact 600 paid by Bob -> A:100, B:200, C:300 => B net +400, A -100, C -300
    _add_and_split_expense(
        client,
        group_id=group_id,
        token=t_a,
        description="Dinner",
        amount="600.00",
        payer_id=u_b,
        participant_ids=[u_a, u_b, u_c],
        split_payload={
            "split_method": "exact",
            "allocations": [
                {"user_id": u_a, "amount": "100.00"},
                {"user_id": u_b, "amount": "200.00"},
                {"user_id": u_c, "amount": "300.00"},
            ],
        },
    )

    # Unsplit expense (500) must NOT skew balances
    client.post(
        f"/api/groups/{group_id}/expenses",
        json={
            "description": "Pending Split Item",
            "amount": "500.00",
            "currency": "INR",
            "payer_id": u_c,
            "participant_ids": [u_a, u_b, u_c],
            "expense_date": "2026-12-05",
        },
        headers=_auth(t_a),
    )

    # Deleted expense must NOT count
    del_id = _add_and_split_expense(
        client,
        group_id=group_id,
        token=t_a,
        description="To Delete",
        amount="300.00",
        payer_id=u_c,
        participant_ids=[u_a, u_b, u_c],
    )
    assert (
        client.delete(f"/api/groups/{group_id}/expenses/{del_id}", headers=_auth(t_a)).status_code
        == 200
    )

    bal = client.get(f"/api/groups/{group_id}/balances", headers=_auth(t_a)).json()
    assert Decimal(bal["total_group_expenses"]) == Decimal("1500.00")
    assert bal["unsplit_expense_count"] == 1
    assert Decimal(bal["unsplit_expense_amount"]) == Decimal("500.00")
    assert bal["is_reconciled"] is True
    assert Decimal(bal["net_balance_sum"]) == Decimal("0.00")

    by_uid = {m["user_id"]: Decimal(m["net_balance"]) for m in bal["members"]}
    # Alice: paid 900, share 300+100=400 => +500
    # Bob: paid 600, share 300+200=500 => +100
    # Carol: paid 0, share 300+300=600 => -600
    assert by_uid[u_a] == Decimal("500.00")
    assert by_uid[u_b] == Decimal("100.00")
    assert by_uid[u_c] == Decimal("-600.00")


# --- Settlement Lifecycle, Validation, Concurrency, Authorization & Audit Tests ---


def test_settlement_lifecycle_validations_and_rollback(
    client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
):
    group_id, users = _create_group_users(client, ["AdminA", "DebtorB", "OtherC"], "s1")
    u_a, u_b, u_c = [u["user"]["id"] for u in users]
    t_a, t_b, t_c = [u["access_token"] for u in users]
    outsider = register_sample_user(client, full_name="Out", email="out.s1@example.com").json()

    _add_and_split_expense(
        client,
        group_id=group_id,
        token=t_a,
        description="Shared Bill",
        amount="900.00",
        payer_id=u_a,
        participant_ids=[u_a, u_b, u_c],
    )
    # A: +600, B: -300, C: -300

    # Non-member blocked
    assert (
        client.get(
            f"/api/groups/{group_id}/balances", headers=_auth(outsider["access_token"])
        ).status_code
        == 403
    )

    # Validation failures: self-settlement, negative/zero, invalid decimals, insufficient debt/credit
    assert (
        client.post(
            f"/api/groups/{group_id}/settlements",
            json={"from_user_id": u_b, "to_user_id": u_b, "amount": "100.00"},
            headers=_auth(t_b),
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/api/groups/{group_id}/settlements",
            json={"from_user_id": u_b, "to_user_id": u_a, "amount": "-10.00"},
            headers=_auth(t_b),
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/api/groups/{group_id}/settlements",
            json={"from_user_id": u_b, "to_user_id": u_a, "amount": "400.00"},
            headers=_auth(t_b),
        ).status_code
        == 400
    )
    assert (
        client.post(
            f"/api/groups/{group_id}/settlements",
            json={"from_user_id": u_a, "to_user_id": u_b, "amount": "100.00"},
            headers=_auth(t_a),
        ).status_code
        == 400
    )

    # Record PENDING settlement (does not change balances yet)
    p1 = client.post(
        f"/api/groups/{group_id}/settlements",
        json={
            "from_user_id": u_b,
            "to_user_id": u_a,
            "amount": "300.00",
            "notes": "UPI transfer",
            "idempotency_key": "idem-b-to-a-300",
        },
        headers=_auth(t_b),
    )
    assert p1.status_code == 201, p1.text
    s1_id = p1.json()["id"]
    assert p1.json()["status"] == "PENDING"

    # Duplicate submission blocked (both via matching pending and idempotency key)
    dup = client.post(
        f"/api/groups/{group_id}/settlements",
        json={"from_user_id": u_b, "to_user_id": u_a, "amount": "300.00"},
        headers=_auth(t_b),
    )
    assert dup.status_code == 409

    # Balance unchanged while PENDING
    bal_pending = client.get(f"/api/groups/{group_id}/balances", headers=_auth(t_b)).json()
    b_bal = next(m["net_balance"] for m in bal_pending["members"] if m["user_id"] == u_b)
    assert Decimal(b_bal) == Decimal("-300.00")

    # Unauthorized completion by 3rd member C -> 403
    unauth_comp = client.post(
        f"/api/groups/{group_id}/settlements/{s1_id}/complete",
        headers=_auth(t_c),
    )
    assert unauth_comp.status_code == 403

    # Complete as sender B -> 200
    comp = client.post(
        f"/api/groups/{group_id}/settlements/{s1_id}/complete",
        headers=_auth(t_b),
    )
    assert comp.status_code == 200
    assert comp.json()["status"] == "COMPLETED"

    # Re-completing completed settlement rejected -> 409 (not counted twice)
    recomp = client.post(
        f"/api/groups/{group_id}/settlements/{s1_id}/complete",
        headers=_auth(t_b),
    )
    assert recomp.status_code == 409

    # Completed settlement cannot be cancelled -> 400
    cancel_done = client.post(
        f"/api/groups/{group_id}/settlements/{s1_id}/cancel",
        headers=_auth(t_a),
    )
    assert cancel_done.status_code == 400

    # Check updated balances: B is now 0.00, A is +300.00
    bal_after = client.get(f"/api/groups/{group_id}/balances", headers=_auth(t_a)).json()
    by_uid = {m["user_id"]: Decimal(m["net_balance"]) for m in bal_after["members"]}
    assert by_uid[u_b] == Decimal("0.00")
    assert by_uid[u_a] == Decimal("300.00")

    # Record C->A pending settlement, cancel it -> balances unaffected
    p2 = client.post(
        f"/api/groups/{group_id}/settlements",
        json={"from_user_id": u_c, "to_user_id": u_a, "amount": "300.00"},
        headers=_auth(t_c),
    ).json()
    s2_id = p2["id"]
    can = client.post(
        f"/api/groups/{group_id}/settlements/{s2_id}/cancel",
        headers=_auth(t_c),
    )
    assert can.status_code == 200
    assert can.json()["status"] == "CANCELLED"

    # Concurrent / second pending overpayment protection:
    # Record two smaller pending settlements (200 + 150 > 300 debt for C); completing 200 succeeds, completing 150 fails (400)!
    s_c1 = client.post(
        f"/api/groups/{group_id}/settlements",
        json={"from_user_id": u_c, "to_user_id": u_a, "amount": "200.00"},
        headers=_auth(t_c),
    ).json()["id"]
    s_c2 = client.post(
        f"/api/groups/{group_id}/settlements",
        json={"from_user_id": u_c, "to_user_id": u_a, "amount": "150.00"},
        headers=_auth(t_c),
    ).json()["id"]
    assert (
        client.post(f"/api/groups/{group_id}/settlements/{s_c1}/complete", headers=_auth(t_c)).status_code
        == 200
    )
    overpay = client.post(
        f"/api/groups/{group_id}/settlements/{s_c2}/complete", headers=_auth(t_c)
    )
    assert overpay.status_code == 400

    # Rollback test on completion failure
    s_c3 = client.post(
        f"/api/groups/{group_id}/settlements",
        json={"from_user_id": u_c, "to_user_id": u_a, "amount": "100.00"},
        headers=_auth(t_c),
    ).json()["id"]

    def broken_audit(*args, **kwargs):
        raise RuntimeError("Simulated settlement audit failure")

    monkeypatch.setattr(settlement_service, "record_audit_log", broken_audit)
    with pytest.raises(RuntimeError, match="Simulated settlement audit failure"):
        client.post(f"/api/groups/{group_id}/settlements/{s_c3}/complete", headers=_auth(t_c))

    db_session.expire_all()
    assert db_session.get(Settlement, uuid.UUID(s_c3)).status == "PENDING"


# --- Section 17 Complete 5-User End-to-End Test ---


def test_five_user_end_to_end_settlement_flow(client: TestClient, db_session: Session):
    names = ["Pawan", "Rahul", "Arjun", "Karthik", "Vijay"]
    group_id, users = _create_group_users(client, names, "e2e5")
    uid_by_name = {u["user"]["full_name"]: u["user"]["id"] for u in users}
    token_by_uid = {u["user"]["id"]: u["access_token"] for u in users}
    all_ids = [uid_by_name[n] for n in names]
    pawan_token = token_by_uid[uid_by_name["Pawan"]]

    # Pawan pays 5000, Rahul pays 2500 (both split equally among 5)
    _add_and_split_expense(
        client,
        group_id=group_id,
        token=pawan_token,
        description="Resort Booking",
        amount="5000.00",
        payer_id=uid_by_name["Pawan"],
        participant_ids=all_ids,
    )
    _add_and_split_expense(
        client,
        group_id=group_id,
        token=token_by_uid[uid_by_name["Rahul"]],
        description="Group Dining",
        amount="2500.00",
        payer_id=uid_by_name["Rahul"],
        participant_ids=all_ids,
    )

    summary = client.get(
        f"/api/groups/{group_id}/balances/summary", headers=_auth(pawan_token)
    ).json()
    assert Decimal(summary["total_paid"]) == Decimal("7500.00")
    assert Decimal(summary["total_allocated"]) == Decimal("7500.00")
    assert Decimal(summary["net_balance_sum"]) == Decimal("0.00")
    assert summary["reconciliation_status"] == "RECONCILED"

    balances = client.get(f"/api/groups/{group_id}/balances", headers=_auth(pawan_token)).json()
    net_by_name = {m["full_name"]: Decimal(m["net_balance"]) for m in balances["members"]}
    assert net_by_name == {
        "Pawan": Decimal("3500.00"),
        "Rahul": Decimal("1000.00"),
        "Arjun": Decimal("-1500.00"),
        "Karthik": Decimal("-1500.00"),
        "Vijay": Decimal("-1500.00"),
    }

    # Fetch optimized debt suggestions
    debts = client.get(f"/api/groups/{group_id}/debts", headers=_auth(pawan_token)).json()
    assert Decimal(debts["total_outstanding_debt"]) == Decimal("4500.00")
    suggestions = debts["suggestions"]
    assert sum(Decimal(s["amount"]) for s in suggestions) == Decimal("4500.00")
    assert len(suggestions) <= 4

    # Record & complete every suggested repayment as the respective sender
    for s in suggestions:
        sender_token = token_by_uid[s["from_user_id"]]
        rec = client.post(
            f"/api/groups/{group_id}/settlements",
            json={
                "from_user_id": s["from_user_id"],
                "to_user_id": s["to_user_id"],
                "amount": s["amount"],
                "notes": "Settling trip balance",
            },
            headers=_auth(sender_token),
        )
        assert rec.status_code == 201, rec.text
        stl_id = rec.json()["id"]

        done = client.post(
            f"/api/groups/{group_id}/settlements/{stl_id}/complete",
            headers=_auth(sender_token),
        )
        assert done.status_code == 200, done.text

    # All 5 members must now have net balance 0.00
    final_bal = client.get(f"/api/groups/{group_id}/balances", headers=_auth(pawan_token)).json()
    assert all(Decimal(m["net_balance"]) == Decimal("0.00") for m in final_bal["members"])

    final_debts = client.get(f"/api/groups/{group_id}/debts", headers=_auth(pawan_token)).json()
    assert final_debts["is_settled"] is True
    assert final_debts["suggestions"] == []

    final_summary = client.get(
        f"/api/groups/{group_id}/balances/summary", headers=_auth(pawan_token)
    ).json()
    assert Decimal(final_summary["total_completed_settlements"]) == Decimal("4500.00")
    assert final_summary["reconciliation_status"] == "RECONCILED"

    # Audit history recorded
    stl_logs = (
        db_session.query(AuditLog)
        .filter(AuditLog.group_id == uuid.UUID(group_id), AuditLog.entity_type == "settlement")
        .all()
    )
    assert len(stl_logs) == len(suggestions) * 2  # created + completed for each
