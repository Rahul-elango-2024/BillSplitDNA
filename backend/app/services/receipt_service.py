"""
Secure Receipt Upload, OCR Orchestration, Confirmation & Linking Service.

Security & Lifecycle Guarantees:
- Validates file extensions, MIME types, actual image bytes (Pillow verify), dimensions, and size.
- Stores uploads under `upload_dir/<group_id>/<uuid>.<ext>` and never exposes filesystem paths.
- Prevents duplicate receipt uploads (SHA-256) and duplicate confirmations (row locking + idempotency).
- Integrates directly with Phase 3 expense services and Phase 4 splitting services on confirmation.
- Preserves receipt files and metadata if a linked expense is later deleted.
"""

import hashlib
import os
import re
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from typing import Optional

from fastapi import HTTPException, UploadFile, status
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.models.expense import Expense, ExpenseSplit
from app.models.group import GroupMember
from app.models.receipt import Receipt
from app.models.user import User
from app.routers.deps import require_group_member
from app.schemas.expense import ExpenseResponse
from app.schemas.receipt import (
    ReceiptConfirmExpenseRequest,
    ReceiptLineItem,
    ReceiptListResponse,
    ReceiptResponse,
)
from app.services.audit_service import record_audit_log
from app.services.expense_service import (
    _load_expense_with_relations,
    _to_expense_response,
    _validate_group_participants,
)
from app.services.ocr_service import (
    ImageValidationError,
    OcrExecutionError,
    extract_receipt_data,
    validate_and_inspect_image,
)
from app.services.splitting_service import SplitValidationError, compute_split_for_request

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB

ALLOWED_FORMATS = {
    "PNG": (".png", "image/png"),
    "JPEG": (".jpg", "image/jpeg"),
    "WEBP": (".webp", "image/webp"),
    "BMP": (".bmp", "image/bmp"),
    "TIFF": (".tiff", "image/tiff"),
}

ALLOWED_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"}
ALLOWED_MIME_TYPES = {
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/webp",
    "image/bmp",
    "image/tiff",
}


def _upload_root() -> Path:
    settings = get_settings()
    root = Path(settings.upload_dir)
    if not root.is_absolute():
        root = Path.cwd() / root
    resolved = root.resolve()
    resolved.mkdir(parents=True, exist_ok=True)
    return resolved


def _resolve_safe_storage_path(storage_key: str) -> Path:
    root = _upload_root()
    candidate = (root / storage_key).resolve()
    if not candidate.is_relative_to(root):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid receipt storage reference",
        )
    return candidate


def _sanitize_filename(name: Optional[str]) -> str:
    base = Path(name or "receipt.png").name
    cleaned = re.sub(r"[^A-Za-z0-9._-]", "_", base).strip("._")
    return (cleaned or "receipt.png")[:200]


def _to_receipt_response(receipt: Receipt) -> ReceiptResponse:
    items = [
        ReceiptLineItem(description=str(it["description"]), amount=Decimal(str(it["amount"])))
        for it in (receipt.extracted_line_items or [])
    ]
    return ReceiptResponse(
        id=receipt.id,
        group_id=receipt.group_id,
        expense_id=receipt.expense_id,
        uploaded_by=receipt.uploaded_by,
        uploader_name=receipt.uploader.full_name if receipt.uploader else "Member",
        original_filename=receipt.original_filename,
        content_type=receipt.content_type,
        file_size_bytes=receipt.file_size_bytes,
        ocr_raw_text=receipt.ocr_raw_text,
        ocr_confidence=receipt.ocr_confidence,
        ocr_error=receipt.ocr_error,
        extracted_merchant=receipt.extracted_merchant,
        extracted_date=receipt.extracted_date,
        extracted_amount=receipt.extracted_amount,
        extracted_line_items=items,
        status=receipt.status,
        created_at=receipt.created_at,
        updated_at=receipt.updated_at,
    )


async def upload_and_parse_receipt(
    db: Session,
    group_id: uuid.UUID,
    current_user: User,
    upload_file: UploadFile,
) -> ReceiptResponse:
    """Validate receipt image upload, store securely, run Tesseract OCR, and save draft."""
    require_group_member(group_id, current_user, db)

    original_name = _sanitize_filename(upload_file.filename)
    ext = Path(original_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file extension. Allowed: PNG, JPG, JPEG, WEBP, BMP, TIFF",
        )

    declared_mime = (upload_file.content_type or "").lower().split(";")[0].strip()
    if declared_mime and declared_mime not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported image content type",
        )

    # Read up to MAX_UPLOAD_BYTES + 1 to detect oversized files safely without unbounded memory
    raw_bytes = await upload_file.read(MAX_UPLOAD_BYTES + 1)
    if not raw_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded receipt file is empty",
        )
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Receipt image exceeds maximum size of 10 MB",
        )

    try:
        pil_format, _, _ = validate_and_inspect_image(raw_bytes)
    except ImageValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    canonical_ext, canonical_mime = ALLOWED_FORMATS[pil_format]
    sha256_hex = hashlib.sha256(raw_bytes).hexdigest()

    existing_dup = (
        db.query(Receipt)
        .filter(
            Receipt.group_id == group_id,
            Receipt.sha256_hash == sha256_hex,
            Receipt.status != "FAILED",
        )
        .first()
    )
    if existing_dup is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate receipt upload: this image has already been uploaded to this group",
        )

    receipt_id = uuid.uuid4()
    storage_key = f"{group_id}/{receipt_id}{canonical_ext}"
    dest_path = _resolve_safe_storage_path(storage_key)

    ocr_status = "PARSED"
    ocr_raw_text: Optional[str] = None
    ocr_confidence: Optional[Decimal] = None
    ocr_error: Optional[str] = None
    extracted_merchant: Optional[str] = None
    extracted_date = None
    extracted_amount: Optional[Decimal] = None
    extracted_line_items = []

    try:
        parsed = extract_receipt_data(raw_bytes)
        ocr_raw_text = parsed.raw_text or None
        ocr_confidence = parsed.confidence
        extracted_merchant = parsed.merchant
        extracted_date = parsed.receipt_date
        extracted_amount = parsed.total_amount
        extracted_line_items = parsed.line_items
    except OcrExecutionError as exc:
        ocr_status = "FAILED"
        ocr_confidence = Decimal("0.00")
        ocr_error = "Tesseract OCR could not process this receipt automatically; please review manually."

    dest_path.parent.mkdir(parents=True, exist_ok=True)
    written_to_disk = False
    try:
        with open(dest_path, "wb") as out_f:
            out_f.write(raw_bytes)
        written_to_disk = True

        receipt = Receipt(
            id=receipt_id,
            group_id=group_id,
            uploaded_by=current_user.id,
            storage_key=storage_key,
            original_filename=original_name,
            content_type=canonical_mime,
            file_size_bytes=len(raw_bytes),
            sha256_hash=sha256_hex,
            ocr_raw_text=ocr_raw_text,
            ocr_confidence=ocr_confidence,
            ocr_error=ocr_error,
            extracted_merchant=extracted_merchant,
            extracted_date=extracted_date,
            extracted_amount=extracted_amount,
            extracted_line_items=extracted_line_items,
            status=ocr_status,
        )
        db.add(receipt)
        db.flush()

        record_audit_log(
            db,
            group_id=group_id,
            actor_id=current_user.id,
            entity_type="receipt",
            entity_id=receipt.id,
            action="ocr_parsed" if ocr_status == "PARSED" else "ocr_failed",
            summary=(
                f"Scanned receipt '{original_name}' ({ocr_status})"
                + (f" · detected {extracted_amount}" if extracted_amount else "")
            ),
            details={
                "original_filename": original_name,
                "status": ocr_status,
                "ocr_confidence": str(ocr_confidence) if ocr_confidence is not None else None,
                "extracted_merchant": extracted_merchant,
                "extracted_amount": str(extracted_amount) if extracted_amount else None,
                "extracted_date": extracted_date.isoformat() if extracted_date else None,
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        if written_to_disk and dest_path.exists():
            try:
                os.unlink(dest_path)
            except OSError:
                pass
        raise

    loaded = (
        db.query(Receipt)
        .options(joinedload(Receipt.uploader))
        .filter(Receipt.id == receipt_id)
        .one()
    )
    return _to_receipt_response(loaded)


def list_group_receipts(
    db: Session,
    group_id: uuid.UUID,
    current_user: User,
    *,
    page: int = 1,
    page_size: int = 20,
) -> ReceiptListResponse:
    """List receipts belonging to a group for an authorized group member."""
    require_group_member(group_id, current_user, db)

    total = db.query(func.count(Receipt.id)).filter(Receipt.group_id == group_id).scalar() or 0
    rows = (
        db.query(Receipt)
        .options(joinedload(Receipt.uploader))
        .filter(Receipt.group_id == group_id)
        .order_by(Receipt.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return ReceiptListResponse(
        items=[_to_receipt_response(r) for r in rows],
        total=int(total),
        page=page,
        page_size=page_size,
    )


def get_receipt_details(
    db: Session,
    group_id: uuid.UUID,
    receipt_id: uuid.UUID,
    current_user: User,
) -> ReceiptResponse:
    """Fetch a single receipt's metadata and OCR extraction details."""
    require_group_member(group_id, current_user, db)
    receipt = (
        db.query(Receipt)
        .options(joinedload(Receipt.uploader))
        .filter(Receipt.id == receipt_id, Receipt.group_id == group_id)
        .first()
    )
    if receipt is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Receipt not found in this group",
        )
    return _to_receipt_response(receipt)


def confirm_receipt_expense(
    db: Session,
    group_id: uuid.UUID,
    receipt_id: uuid.UUID,
    current_user: User,
    payload: ReceiptConfirmExpenseRequest,
) -> ExpenseResponse:
    """
    Create a split-reconciled expense from a user-confirmed receipt inside one transaction.

    Protects against duplicate confirmations via row locking and optional idempotency key.
    """
    require_group_member(group_id, current_user, db)

    try:
        receipt = (
            db.query(Receipt)
            .filter(Receipt.id == receipt_id, Receipt.group_id == group_id)
            .with_for_update()
            .first()
        )
        if receipt is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Receipt not found in this group",
            )

        if payload.idempotency_key:
            dup_key = (
                db.query(Receipt)
                .filter(
                    Receipt.group_id == group_id,
                    Receipt.confirm_idempotency_key == payload.idempotency_key,
                )
                .first()
            )
            if dup_key is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Duplicate receipt confirmation request",
                )

        if receipt.status == "LINKED" or receipt.expense_id is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This receipt has already been confirmed and linked to an expense",
            )

        member_ids = set(
            db.execute(select(GroupMember.user_id).where(GroupMember.group_id == group_id))
            .scalars()
            .all()
        )
        if payload.payer_id not in member_ids:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Payer must be a member of the group",
            )

        computed_splits = compute_split_for_request(
            expense_amount=payload.amount,
            split_method=payload.split_method,
            participant_ids=payload.participant_ids,
            allocations=payload.allocations,
            member_ids=member_ids,
        )
        _validate_group_participants(
            db, group_id, payload.payer_id, [item.user_id for item in computed_splits]
        )

        expense = Expense(
            group_id=group_id,
            paid_by=payload.payer_id,
            created_by=current_user.id,
            description=payload.description,
            merchant=payload.merchant,
            category=payload.category,
            notes=payload.notes,
            amount=payload.amount,
            currency=payload.currency,
            split_method=payload.split_method,
            expense_date=payload.expense_date,
        )
        db.add(expense)
        db.flush()

        for item in computed_splits:
            db.add(
                ExpenseSplit(
                    expense_id=expense.id,
                    user_id=item.user_id,
                    owed_amount=item.owed_amount,
                    percentage=item.percentage,
                    shares=item.shares,
                )
            )

        receipt.expense_id = expense.id
        receipt.status = "LINKED"
        receipt.confirm_idempotency_key = payload.idempotency_key
        receipt.updated_at = datetime.now(timezone.utc)

        record_audit_log(
            db,
            group_id=group_id,
            actor_id=current_user.id,
            entity_type="expense",
            entity_id=expense.id,
            action="created",
            summary=(
                f"Created expense '{expense.description}' from confirmed receipt "
                f"({expense.currency} {expense.amount}, {payload.split_method} split)"
            ),
            details={
                "source": "receipt_ocr",
                "receipt_id": str(receipt.id),
                "description": expense.description,
                "merchant": expense.merchant,
                "amount": str(expense.amount),
                "currency": expense.currency,
                "split_method": payload.split_method,
            },
        )
        record_audit_log(
            db,
            group_id=group_id,
            actor_id=current_user.id,
            entity_type="receipt",
            entity_id=receipt.id,
            action="linked",
            summary=f"Confirmed and linked receipt '{receipt.original_filename}' to '{expense.description}'",
            details={"expense_id": str(expense.id)},
        )
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except (SplitValidationError, ValidationError) as exc:
        db.rollback()
        detail = (
            exc.errors()[0].get("msg", "Invalid split allocation")
            if isinstance(exc, ValidationError)
            else str(exc)
        )
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=detail) from exc
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate receipt confirmation request",
        ) from exc
    except Exception:
        db.rollback()
        raise

    loaded_expense = _load_expense_with_relations(db, group_id, expense.id)
    return _to_expense_response(loaded_expense)


def link_receipt_to_expense(
    db: Session,
    group_id: uuid.UUID,
    receipt_id: uuid.UUID,
    expense_id: uuid.UUID,
    current_user: User,
) -> ReceiptResponse:
    """Link an unlinked receipt in the same group to an existing expense."""
    _, membership = require_group_member(group_id, current_user, db)

    try:
        receipt = (
            db.query(Receipt)
            .filter(Receipt.id == receipt_id, Receipt.group_id == group_id)
            .with_for_update()
            .first()
        )
        if receipt is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Receipt not found in this group",
            )

        if receipt.status == "LINKED" or receipt.expense_id is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Receipt is already linked to an expense",
            )

        expense = (
            db.query(Expense)
            .filter(Expense.id == expense_id, Expense.group_id == group_id)
            .with_for_update()
            .first()
        )
        if expense is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Target expense not found in this group",
            )

        if expense.created_by != current_user.id and membership.role != "admin":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the expense creator or a group admin can link a receipt to this expense",
            )

        receipt.expense_id = expense.id
        receipt.status = "LINKED"
        receipt.updated_at = datetime.now(timezone.utc)
        if not expense.merchant and receipt.extracted_merchant:
            expense.merchant = receipt.extracted_merchant

        record_audit_log(
            db,
            group_id=group_id,
            actor_id=current_user.id,
            entity_type="receipt",
            entity_id=receipt.id,
            action="linked",
            summary=f"Linked receipt '{receipt.original_filename}' to '{expense.description}'",
            details={"expense_id": str(expense.id)},
        )
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise

    loaded = (
        db.query(Receipt)
        .options(joinedload(Receipt.uploader))
        .filter(Receipt.id == receipt_id)
        .one()
    )
    return _to_receipt_response(loaded)


def get_receipt_file_for_download(
    db: Session,
    group_id: uuid.UUID,
    receipt_id: uuid.UUID,
    current_user: User,
) -> tuple[Path, str, str]:
    """Authorize group member and return internal Path, content_type, and safe filename."""
    require_group_member(group_id, current_user, db)
    receipt = (
        db.query(Receipt)
        .filter(Receipt.id == receipt_id, Receipt.group_id == group_id)
        .first()
    )
    if receipt is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Receipt not found in this group",
        )

    file_path = _resolve_safe_storage_path(receipt.storage_key)
    if not file_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Receipt file is unavailable",
        )
    return file_path, receipt.content_type, receipt.original_filename
