import uuid
from decimal import Decimal
from io import BytesIO
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFont
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.expense import Expense
from app.models.receipt import Receipt
from app.services import ocr_service, receipt_service
from app.services.ocr_service import OcrExecutionError
from tests.test_auth import register_sample_user


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _make_receipt_png(lines: list[str]) -> bytes:
    """Render a crisp synthetic receipt image in memory for real Tesseract OCR testing."""
    img = Image.new("RGB", (900, 620), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("arial.ttf", 28)
    except OSError:
        font = ImageFont.load_default()

    y = 40
    for line in lines:
        draw.text((50, y), line, fill=(15, 23, 42), font=font)
        y += 52

    buf = BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _setup_group(client: TestClient):
    admin = register_sample_user(client, full_name="Rahul", email="rahul.r@example.com").json()
    arjun = register_sample_user(client, full_name="Arjun", email="arjun.r@example.com").json()
    outsider = register_sample_user(client, full_name="Out", email="out.r@example.com").json()

    gid = client.post(
        "/api/groups",
        json={"name": "OCR Trip", "currency": "INR"},
        headers=_auth(admin["access_token"]),
    ).json()["id"]

    res = client.post(
        f"/api/groups/{gid}/members",
        json={"email": arjun["user"]["email"]},
        headers=_auth(admin["access_token"]),
    )
    assert res.status_code == 201
    return gid, admin, arjun, outsider


def test_real_tesseract_ocr_confirmation_splitting_and_balances(
    client: TestClient, db_session: Session
):
    group_id, admin, arjun, outsider = _setup_group(client)
    u_r, u_a = admin["user"]["id"], arjun["user"]["id"]

    receipt_png = _make_receipt_png(
        [
            "COASTAL SPICE CAFE",
            "Date: 2026-12-05",
            "Masala Dosa       180.00",
            "Filter Coffee      70.00",
            "SubTotal          250.00",
            "Grand Total       250.00",
        ]
    )

    upload = client.post(
        f"/api/groups/{group_id}/receipts/ocr",
        files={"file": ("cafe_bill.png", receipt_png, "image/png")},
        headers=_auth(admin["access_token"]),
    )
    assert upload.status_code == 201, upload.text
    rec = upload.json()
    receipt_id = rec["id"]

    assert rec["status"] == "PARSED"
    assert rec["expense_id"] is None
    assert "storage_key" not in rec
    assert "receipt_path" not in rec
    assert Decimal(rec["ocr_confidence"]) > Decimal("0.00")
    assert rec["extracted_merchant"] is not None
    assert "COASTAL" in rec["extracted_merchant"].upper()
    assert rec["extracted_date"] == "2026-12-05"
    assert Decimal(rec["extracted_amount"]) == Decimal("250.00")
    assert len(rec["extracted_line_items"]) >= 1

    # OCR alone must NOT create an expense automatically
    assert db_session.query(Expense).count() == 0

    # Duplicate upload (exact same image) rejected with 409
    dup_upload = client.post(
        f"/api/groups/{group_id}/receipts/ocr",
        files={"file": ("cafe_bill_copy.png", receipt_png, "image/png")},
        headers=_auth(admin["access_token"]),
    )
    assert dup_upload.status_code == 409

    # Invalid split reconciliation during confirm must fail without linking or creating expense
    bad_confirm = client.post(
        f"/api/groups/{group_id}/receipts/{receipt_id}/confirm-expense",
        json={
            "description": "Cafe Lunch",
            "merchant": "Coastal Spice Cafe",
            "amount": "260.00",
            "currency": "INR",
            "payer_id": u_r,
            "expense_date": "2026-12-05",
            "split_method": "exact",
            "allocations": [
                {"user_id": u_r, "amount": "100.00"},
                {"user_id": u_a, "amount": "100.00"},
            ],
        },
        headers=_auth(admin["access_token"]),
    )
    assert bad_confirm.status_code == 422
    assert db_session.query(Expense).count() == 0

    # Confirm with user-edited amount (260.00) and exact split (160.00 / 100.00) + idempotency key
    confirm = client.post(
        f"/api/groups/{group_id}/receipts/{receipt_id}/confirm-expense",
        json={
            "description": "Cafe Lunch Edited",
            "merchant": "Coastal Spice Cafe",
            "amount": "260.00",
            "currency": "INR",
            "payer_id": u_r,
            "expense_date": "2026-12-05",
            "category": "Food & Dining",
            "notes": "Added Rs 10 tip",
            "split_method": "exact",
            "allocations": [
                {"user_id": u_r, "amount": "160.00"},
                {"user_id": u_a, "amount": "100.00"},
            ],
            "idempotency_key": "confirm-cafe-1",
        },
        headers=_auth(admin["access_token"]),
    )
    assert confirm.status_code == 201, confirm.text
    exp = confirm.json()
    assert exp["receipt_id"] == receipt_id
    assert exp["merchant"] == "Coastal Spice Cafe"
    assert Decimal(exp["amount"]) == Decimal("260.00")
    assert exp["split_method"] == "exact"

    # Repeated confirmation rejected (409)
    dup_confirm = client.post(
        f"/api/groups/{group_id}/receipts/{receipt_id}/confirm-expense",
        json={
            "description": "Cafe Lunch Duplicate",
            "amount": "260.00",
            "currency": "INR",
            "payer_id": u_r,
            "expense_date": "2026-12-05",
            "split_method": "equal",
            "participant_ids": [u_r, u_a],
            "idempotency_key": "confirm-cafe-1",
        },
        headers=_auth(admin["access_token"]),
    )
    assert dup_confirm.status_code == 409

    # Phase 5 balances reflect the confirmed split expense immediately (Rahul +100, Arjun -100)
    bal = client.get(f"/api/groups/{group_id}/balances", headers=_auth(arjun["access_token"])).json()
    by_uid = {m["user_id"]: Decimal(m["net_balance"]) for m in bal["members"]}
    assert by_uid[u_r] == Decimal("100.00")
    assert by_uid[u_a] == Decimal("-100.00")

    # Authorized view & download vs unauthorized outsider
    assert (
        client.get(f"/api/groups/{group_id}/receipts/{receipt_id}/file").status_code == 401
    )
    assert (
        client.get(
            f"/api/groups/{group_id}/receipts/{receipt_id}/file",
            headers=_auth(outsider["access_token"]),
        ).status_code
        == 403
    )

    dl = client.get(
        f"/api/groups/{group_id}/receipts/{receipt_id}/file?download=true",
        headers=_auth(arjun["access_token"]),
    )
    assert dl.status_code == 200
    assert dl.headers["x-content-type-options"] == "nosniff"
    assert "attachment;" in dl.headers["content-disposition"]
    assert dl.content == receipt_png


def test_upload_validation_failure_cleanup_and_ocr_fallback(
    client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
):
    group_id, admin, arjun, _ = _setup_group(client)
    u_r, u_a = admin["user"]["id"], arjun["user"]["id"]
    upload_root = Path(get_settings().upload_dir).resolve()
    files_before = {p for p in upload_root.rglob("*") if p.is_file()}

    # Reject non-image extension
    bad_ext = client.post(
        f"/api/groups/{group_id}/receipts/ocr",
        files={"file": ("script.txt", b"hello world", "text/plain")},
        headers=_auth(admin["access_token"]),
    )
    assert bad_ext.status_code == 400

    # Reject spoofed PNG (invalid magic bytes / content)
    spoof = client.post(
        f"/api/groups/{group_id}/receipts/ocr",
        files={"file": ("fake.png", b"not-a-real-png-binary", "image/png")},
        headers=_auth(admin["access_token"]),
    )
    assert spoof.status_code == 400

    # Reject oversized > 10 MB
    big = client.post(
        f"/api/groups/{group_id}/receipts/ocr",
        files={"file": ("huge.png", b"0" * (10 * 1024 * 1024 + 10), "image/png")},
        headers=_auth(admin["access_token"]),
    )
    assert big.status_code == 413

    # Reject excessive image dimensions (> 4096px)
    tall_buf = BytesIO()
    Image.new("RGB", (4500, 100), color=(255, 255, 255)).save(tall_buf, format="PNG")
    oversize_dim = client.post(
        f"/api/groups/{group_id}/receipts/ocr",
        files={"file": ("wide.png", tall_buf.getvalue(), "image/png")},
        headers=_auth(admin["access_token"]),
    )
    assert oversize_dim.status_code == 400
    assert {p for p in upload_root.rglob("*") if p.is_file()} == files_before

    # DB failure during upload must also clean up stored file on disk
    clean_png = _make_receipt_png(["ROLLBACK TEST", "Total 120.00"])
    with monkeypatch.context() as m:
        m.setattr(
            receipt_service,
            "record_audit_log",
            lambda *a, **kw: (_ for _ in ()).throw(RuntimeError("Simulated receipt audit failure")),
        )
        with pytest.raises(RuntimeError, match="Simulated receipt audit failure"):
            client.post(
                f"/api/groups/{group_id}/receipts/ocr",
                files={"file": ("rollback.png", clean_png, "image/png")},
                headers=_auth(admin["access_token"]),
            )
    assert {p for p in upload_root.rglob("*") if p.is_file()} == files_before

    # Failed OCR (e.g., timeout) still saves valid image safely with FAILED status and allows manual confirm
    valid_png = _make_receipt_png(["MANUAL FALLBACK", "Total 100.00"])
    monkeypatch.setattr(
        receipt_service,
        "extract_receipt_data",
        lambda _: (_ for _ in ()).throw(OcrExecutionError("Simulated timeout")),
    )
    failed_ocr = client.post(
        f"/api/groups/{group_id}/receipts/ocr",
        files={"file": ("timeout_bill.png", valid_png, "image/png")},
        headers=_auth(admin["access_token"]),
    )
    assert failed_ocr.status_code == 201
    assert failed_ocr.json()["status"] == "FAILED"
    assert failed_ocr.json()["ocr_error"] is not None

    # Manual confirmation with percentage split still succeeds
    manual_confirm = client.post(
        f"/api/groups/{group_id}/receipts/{failed_ocr.json()['id']}/confirm-expense",
        json={
            "description": "Manual Entry From Failed OCR",
            "amount": "200.00",
            "currency": "INR",
            "payer_id": u_r,
            "expense_date": "2026-12-05",
            "split_method": "percentage",
            "allocations": [
                {"user_id": u_r, "percentage": "60"},
                {"user_id": u_a, "percentage": "40"},
            ],
        },
        headers=_auth(admin["access_token"]),
    )
    assert manual_confirm.status_code == 201
    assert manual_confirm.json()["split_method"] == "percentage"


def test_link_receipt_expense_deletion_and_transaction_history(
    client: TestClient, db_session: Session
):
    group_id, admin, arjun, outsider = _setup_group(client)
    u_r, u_a = admin["user"]["id"], arjun["user"]["id"]

    # Create an existing expense
    exp = client.post(
        f"/api/groups/{group_id}/expenses",
        json={
            "description": "Cab Ride",
            "amount": "500.00",
            "currency": "INR",
            "payer_id": u_r,
            "participant_ids": [u_r, u_a],
            "expense_date": "2026-12-05",
            "category": "Travel & Transport",
        },
        headers=_auth(admin["access_token"]),
    ).json()
    exp_id = exp["id"]

    receipt_png = _make_receipt_png(["CITY TAXI", "2026-12-05", "Total 500.00"])
    rec = client.post(
        f"/api/groups/{group_id}/receipts/ocr",
        files={"file": ("cab.png", receipt_png, "image/png")},
        headers=_auth(arjun["access_token"]),
    ).json()
    rec_id = rec["id"]

    # Arjun (non-creator, non-admin) cannot link receipt to Admin's expense
    unauth_link = client.post(
        f"/api/groups/{group_id}/expenses/{exp_id}/receipt",
        json={"receipt_id": rec_id},
        headers=_auth(arjun["access_token"]),
    )
    assert unauth_link.status_code == 403

    # Admin links receipt to existing expense
    link_ok = client.post(
        f"/api/groups/{group_id}/expenses/{exp_id}/receipt",
        json={"receipt_id": rec_id},
        headers=_auth(admin["access_token"]),
    )
    assert link_ok.status_code == 200
    assert link_ok.json()["status"] == "LINKED"
    assert link_ok.json()["expense_id"] == exp_id

    # Re-linking already linked receipt blocked (409)
    relink = client.post(
        f"/api/groups/{group_id}/receipts/{rec_id}/link",
        json={"expense_id": exp_id},
        headers=_auth(admin["access_token"]),
    )
    assert relink.status_code == 409

    # Deleting linked expense preserves receipt file & metadata cleanly
    del_exp = client.delete(
        f"/api/groups/{group_id}/expenses/{exp_id}",
        headers=_auth(admin["access_token"]),
    )
    assert del_exp.status_code == 200

    rec_after = client.get(
        f"/api/groups/{group_id}/receipts/{rec_id}",
        headers=_auth(admin["access_token"]),
    )
    assert rec_after.status_code == 200
    assert rec_after.json()["expense_id"] is None
    assert rec_after.json()["status"] == "PARSED"

    file_still_there = client.get(
        f"/api/groups/{group_id}/receipts/{rec_id}/file",
        headers=_auth(admin["access_token"]),
    )
    assert file_still_there.status_code == 200

    # Transaction history filtering, pagination & outsider isolation
    hist_all = client.get(
        f"/api/groups/{group_id}/history?page=1&page_size=3",
        headers=_auth(arjun["access_token"]),
    )
    assert hist_all.status_code == 200
    assert hist_all.json()["total"] >= 5
    assert len(hist_all.json()["items"]) == 3

    hist_receipt = client.get(
        f"/api/history?group_id={group_id}&entity_type=receipt",
        headers=_auth(admin["access_token"]),
    ).json()
    assert hist_receipt["total"] == 2  # ocr_parsed + linked

    hist_search = client.get(
        f"/api/groups/{group_id}/history?search=Cab%20Ride",
        headers=_auth(admin["access_token"]),
    ).json()
    assert hist_search["total"] >= 2

    # Outsider blocked from group history and sees empty /api/history
    assert (
        client.get(
            f"/api/groups/{group_id}/history", headers=_auth(outsider["access_token"])
        ).status_code
        == 403
    )
    assert (
        client.get("/api/history", headers=_auth(outsider["access_token"])).json()["total"] == 0
    )
