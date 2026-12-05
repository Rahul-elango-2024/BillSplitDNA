from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.group import GroupMember
from tests.test_auth import register_sample_user


def _auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_group_crud_and_permissions(client: TestClient, db_session: Session):
    alice = register_sample_user(client, full_name="Alice", email="alice.g@example.com").json()
    bob = register_sample_user(client, full_name="Bob", email="bob.g@example.com").json()
    charlie = register_sample_user(
        client, full_name="Charlie", email="charlie.g@example.com"
    ).json()

    # Alice creates a group and becomes admin
    create_resp = client.post(
        "/api/groups",
        json={"name": "Tahoe Cabin", "description": "Winter trip", "currency": "USD"},
        headers=_auth_headers(alice["access_token"]),
    )
    assert create_resp.status_code == 201, create_resp.text
    group = create_resp.json()
    group_id = group["id"]
    assert group["my_role"] == "admin"
    assert group["member_count"] == 1
    assert group["members"][0]["role"] == "admin"

    # List groups shows only groups user belongs to
    alice_list = client.get("/api/groups", headers=_auth_headers(alice["access_token"])).json()
    assert len(alice_list) == 1
    assert alice_list[0]["id"] == group_id
    assert alice_list[0]["member_count"] == 1
    assert alice_list[0]["my_role"] == "admin"

    bob_list = client.get("/api/groups", headers=_auth_headers(bob["access_token"])).json()
    assert bob_list == []

    # Non-member cannot access group
    non_member_get = client.get(
        f"/api/groups/{group_id}", headers=_auth_headers(bob["access_token"])
    )
    assert non_member_get.status_code == 403

    # Admin adds Bob (even if client tries passing role="admin", server ignores and sets "member")
    add_bob = client.post(
        f"/api/groups/{group_id}/members",
        json={"email": "bob.g@example.com", "role": "admin"},
        headers=_auth_headers(alice["access_token"]),
    )
    assert add_bob.status_code == 201
    assert add_bob.json()["role"] == "member"

    # Bob can now view group details
    bob_get = client.get(f"/api/groups/{group_id}", headers=_auth_headers(bob["access_token"]))
    assert bob_get.status_code == 200
    assert bob_get.json()["member_count"] == 2
    assert bob_get.json()["my_role"] == "member"

    # Non-admin (Bob) cannot update or delete group, or add/remove members
    bob_update = client.put(
        f"/api/groups/{group_id}",
        json={"name": "Hacked Name"},
        headers=_auth_headers(bob["access_token"]),
    )
    assert bob_update.status_code == 403

    bob_add = client.post(
        f"/api/groups/{group_id}/members",
        json={"email": "charlie.g@example.com"},
        headers=_auth_headers(bob["access_token"]),
    )
    assert bob_add.status_code == 403

    bob_delete = client.delete(
        f"/api/groups/{group_id}", headers=_auth_headers(bob["access_token"])
    )
    assert bob_delete.status_code == 403

    # Admin can update group
    alice_update = client.put(
        f"/api/groups/{group_id}",
        json={"name": "Tahoe Ski Trip", "description": "Updated"},
        headers=_auth_headers(alice["access_token"]),
    )
    assert alice_update.status_code == 200
    assert alice_update.json()["name"] == "Tahoe Ski Trip"

    # Non-admin cannot access Charlie's outsider status, and admin can delete group cleanly
    alice_delete = client.delete(
        f"/api/groups/{group_id}", headers=_auth_headers(alice["access_token"])
    )
    assert alice_delete.status_code == 200

    # Verify no orphaned group_members rows remain
    remaining_members = (
        db_session.query(GroupMember).filter(GroupMember.group_id == group_id).all()
    )
    assert remaining_members == []


def test_member_management_edge_cases(client: TestClient):
    alice = register_sample_user(client, full_name="Alice", email="alice.m@example.com").json()
    bob = register_sample_user(client, full_name="Bob", email="bob.m@example.com").json()

    group_id = client.post(
        "/api/groups",
        json={"name": "Roommates"},
        headers=_auth_headers(alice["access_token"]),
    ).json()["id"]

    # Reject unknown user email
    unknown_resp = client.post(
        f"/api/groups/{group_id}/members",
        json={"email": "nobody@example.com"},
        headers=_auth_headers(alice["access_token"]),
    )
    assert unknown_resp.status_code == 404

    # Add Bob
    add_bob = client.post(
        f"/api/groups/{group_id}/members",
        json={"email": "bob.m@example.com"},
        headers=_auth_headers(alice["access_token"]),
    )
    assert add_bob.status_code == 201

    # Reject duplicate membership
    dup_bob = client.post(
        f"/api/groups/{group_id}/members",
        json={"email": "bob.m@example.com"},
        headers=_auth_headers(alice["access_token"]),
    )
    assert dup_bob.status_code == 409

    # Prevent removal of the last admin (Alice)
    remove_self = client.delete(
        f"/api/groups/{group_id}/members/{alice['user']['id']}",
        headers=_auth_headers(alice["access_token"]),
    )
    assert remove_self.status_code == 400

    # Non-admin Bob cannot remove Alice or himself
    bob_remove = client.delete(
        f"/api/groups/{group_id}/members/{alice['user']['id']}",
        headers=_auth_headers(bob["access_token"]),
    )
    assert bob_remove.status_code == 403

    # Admin Alice can remove Bob
    remove_bob = client.delete(
        f"/api/groups/{group_id}/members/{bob['user']['id']}",
        headers=_auth_headers(alice["access_token"]),
    )
    assert remove_bob.status_code == 200

    members = client.get(
        f"/api/groups/{group_id}/members",
        headers=_auth_headers(alice["access_token"]),
    ).json()
    assert len(members) == 1
    assert members[0]["user_id"] == alice["user"]["id"]
