from datetime import timedelta

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.security import create_access_token, decode_access_token
from app.models.user import User


def register_sample_user(
    client: TestClient,
    *,
    full_name: str = "Alice Tester",
    email: str = "alice@example.com",
    password: str = "StrongPass1",
    confirm_password: str | None = None,
):
    return client.post(
        "/api/auth/register",
        json={
            "full_name": full_name,
            "email": email,
            "password": password,
            "confirm_password": confirm_password if confirm_password is not None else password,
        },
    )


def test_register_success_and_password_is_hashed(client: TestClient, db_session: Session):
    resp = register_sample_user(client)
    assert resp.status_code == 201, resp.text
    data = resp.json()
    assert data["token_type"] == "bearer"
    assert isinstance(data["access_token"], str) and len(data["access_token"]) > 20
    assert data["user"]["email"] == "alice@example.com"
    assert data["user"]["full_name"] == "Alice Tester"
    assert "password_hash" not in data["user"]

    stored = db_session.query(User).filter(User.email == "alice@example.com").one()
    assert stored.password_hash != "StrongPass1"
    assert stored.password_hash.startswith("$2")


def test_register_duplicate_email_rejected(client: TestClient):
    first = register_sample_user(client, email="dup@example.com")
    assert first.status_code == 201
    second = register_sample_user(client, email="DUP@example.com")
    assert second.status_code == 409


def test_register_invalid_email_rejected(client: TestClient):
    resp = register_sample_user(client, email="not-an-email")
    assert resp.status_code == 422


def test_register_weak_or_mismatched_password_rejected(client: TestClient):
    weak_short = register_sample_user(client, password="Ab1", confirm_password="Ab1")
    assert weak_short.status_code == 422

    weak_no_digit = register_sample_user(client, password="OnlyLetters", confirm_password="OnlyLetters")
    assert weak_no_digit.status_code == 422

    mismatch = register_sample_user(
        client, password="StrongPass1", confirm_password="DifferentPass1"
    )
    assert mismatch.status_code == 422


def test_login_success_and_jwt_claims(client: TestClient):
    reg = register_sample_user(client, email="login@example.com", password="LoginPass1")
    assert reg.status_code == 201
    user_id = reg.json()["user"]["id"]

    login = client.post(
        "/api/auth/login",
        json={"email": "login@example.com", "password": "LoginPass1"},
    )
    assert login.status_code == 200
    body = login.json()
    assert body["token_type"] == "bearer"
    claims = decode_access_token(body["access_token"])
    assert claims["sub"] == user_id
    assert "exp" in claims


def test_login_incorrect_password_and_unknown_email_rejected(client: TestClient):
    register_sample_user(client, email="known@example.com", password="KnownPass1")

    wrong_pw = client.post(
        "/api/auth/login",
        json={"email": "known@example.com", "password": "WrongPassword9"},
    )
    assert wrong_pw.status_code == 401

    unknown = client.post(
        "/api/auth/login",
        json={"email": "missing@example.com", "password": "KnownPass1"},
    )
    assert unknown.status_code == 401


def test_protected_endpoint_auth_guards(client: TestClient, db_session: Session):
    no_token = client.get("/api/auth/me")
    assert no_token.status_code == 401

    bad_token = client.get(
        "/api/auth/me", headers={"Authorization": "Bearer not.a.valid.jwt"}
    )
    assert bad_token.status_code == 401

    reg = register_sample_user(client, email="guard@example.com")
    assert reg.status_code == 201
    user_id = reg.json()["user"]["id"]
    token = reg.json()["access_token"]

    valid_resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert valid_resp.status_code == 200
    assert valid_resp.json()["email"] == "guard@example.com"

    expired_token = create_access_token(user_id, expires_delta=timedelta(minutes=-5))
    expired_resp = client.get(
        "/api/auth/me", headers={"Authorization": f"Bearer {expired_token}"}
    )
    assert expired_resp.status_code == 401

    # Inactive user token must be rejected
    user_obj = db_session.query(User).filter(User.email == "guard@example.com").one()
    user_obj.is_active = False
    db_session.commit()

    inactive_resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert inactive_resp.status_code == 401


def test_update_profile_and_health_preserved(client: TestClient):
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    reg = register_sample_user(client, email="prof@example.com").json()
    headers = {"Authorization": f"Bearer {reg['access_token']}"}
    update = client.put(
        "/api/auth/me",
        json={"full_name": "Updated Name", "default_currency": "INR", "avatar_color": "#0EA5E9"},
        headers=headers,
    )
    assert update.status_code == 200
    assert update.json()["full_name"] == "Updated Name"
    assert update.json()["default_currency"] == "INR"
    assert update.json()["avatar_color"] == "#0EA5E9"


def test_cors_allows_loopback_ports_and_blocks_unknown_origins(client: TestClient):
    s = Settings(cors_origins="http://localhost:5180")
    assert s.cors_origin_list == ["http://localhost:5180", "http://127.0.0.1:5180"]

    for allowed_origin in (
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
    ):
        preflight = client.options(
            "/api/auth/login",
            headers={
                "Origin": allowed_origin,
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "content-type",
            },
        )
        assert preflight.status_code == 200
        assert preflight.headers.get("access-control-allow-origin") == allowed_origin

    blocked = client.options(
        "/api/auth/login",
        headers={
            "Origin": "https://evil.example.com",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert blocked.status_code == 400
    assert "access-control-allow-origin" not in blocked.headers
