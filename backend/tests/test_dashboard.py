from decimal import Decimal

from fastapi.testclient import TestClient

from tests.test_auth import register_sample_user


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_dashboard_live_aggregation(client: TestClient):
    u1 = register_sample_user(client, full_name="Dash Admin", email="dash1@example.com").json()
    u2 = register_sample_user(client, full_name="Dash Member", email="dash2@example.com").json()
    t1, t2 = u1["access_token"], u2["access_token"]

    # Empty dashboard
    empty = client.get("/api/dashboard", headers=_auth(t1))
    assert empty.status_code == 200
    assert empty.json()["total_groups"] == 0
    assert Decimal(empty.json()["net_balance"]) == Decimal("0.00")

    gid = client.post(
        "/api/groups",
        json={"name": "Dash Group", "currency": "INR"},
        headers=_auth(t1),
    ).json()["id"]
    client.post(
        f"/api/groups/{gid}/members",
        json={"email": "dash2@example.com"},
        headers=_auth(t1),
    )

    exp = client.post(
        f"/api/groups/{gid}/expenses",
        json={
            "description": "Office Lunch",
            "amount": "1000.00",
            "currency": "INR",
            "payer_id": u1["user"]["id"],
            "participant_ids": [u1["user"]["id"], u2["user"]["id"]],
            "expense_date": "2026-12-05",
            "category": "Food & Dining",
        },
        headers=_auth(t1),
    ).json()

    client.post(
        f"/api/groups/{gid}/expenses/{exp['id']}/split",
        json={"split_method": "equal", "participant_ids": [u1["user"]["id"], u2["user"]["id"]]},
        headers=_auth(t1),
    )

    d1 = client.get("/api/dashboard", headers=_auth(t1)).json()
    d2 = client.get("/api/dashboard", headers=_auth(t2)).json()

    assert d1["total_groups"] == 1
    assert d1["admin_groups"] == 1
    assert d1["total_expenses_count"] == 1
    assert Decimal(d1["total_owed_to_you"]) == Decimal("500.00")
    assert Decimal(d2["total_you_owe"]) == Decimal("500.00")
    assert d1["category_spending"][0]["category"] == "Food & Dining"
    assert len(d1["recent_expenses"]) == 1
    assert len(d1["recent_activity"]) >= 3
