import uuid

from fastapi import APIRouter, Depends, File, Query, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.user import User
from app.routers.deps import get_current_user
from app.schemas.expense import ExpenseResponse
from app.schemas.receipt import (
    ReceiptConfirmExpenseRequest,
    ReceiptLinkRequest,
    ReceiptListResponse,
    ReceiptResponse,
)
from app.services.receipt_service import (
    confirm_receipt_expense,
    get_receipt_details,
    get_receipt_file_for_download,
    link_receipt_to_expense,
    list_group_receipts,
    upload_and_parse_receipt,
)

router = APIRouter(prefix="/api/groups/{group_id}", tags=["receipts"])


class ExpenseAttachReceiptRequest(BaseModel):
    receipt_id: uuid.UUID


@router.post(
    "/receipts/ocr",
    response_model=ReceiptResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_receipt_ocr_endpoint(
    group_id: uuid.UUID,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReceiptResponse:
    """Upload a receipt image, run Tesseract OCR, and return editable draft fields."""
    return await upload_and_parse_receipt(db, group_id, current_user, file)


@router.get("/receipts", response_model=ReceiptListResponse)
def list_group_receipts_endpoint(
    group_id: uuid.UUID,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReceiptListResponse:
    """List receipts uploaded in a group (group members only)."""
    return list_group_receipts(db, group_id, current_user, page=page, page_size=page_size)


@router.get("/receipts/{receipt_id}", response_model=ReceiptResponse)
def get_receipt_details_endpoint(
    group_id: uuid.UUID,
    receipt_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReceiptResponse:
    """Return metadata and OCR extraction results for a receipt."""
    return get_receipt_details(db, group_id, receipt_id, current_user)


@router.get("/receipts/{receipt_id}/file")
def download_receipt_file_endpoint(
    group_id: uuid.UUID,
    receipt_id: uuid.UUID,
    download: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FileResponse:
    """Stream or download an uploaded receipt image for authorized group members."""
    file_path, content_type, filename = get_receipt_file_for_download(
        db, group_id, receipt_id, current_user
    )
    disposition = "attachment" if download else "inline"
    return FileResponse(
        path=str(file_path),
        media_type=content_type,
        headers={
            "Content-Disposition": f'{disposition}; filename="{filename}"',
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )


@router.post(
    "/receipts/{receipt_id}/confirm-expense",
    response_model=ExpenseResponse,
    status_code=status.HTTP_201_CREATED,
)
def confirm_receipt_expense_endpoint(
    group_id: uuid.UUID,
    receipt_id: uuid.UUID,
    payload: ReceiptConfirmExpenseRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ExpenseResponse:
    """Create a split-reconciled expense from user-confirmed receipt fields."""
    return confirm_receipt_expense(db, group_id, receipt_id, current_user, payload)


@router.post("/receipts/{receipt_id}/link", response_model=ReceiptResponse)
def link_receipt_endpoint(
    group_id: uuid.UUID,
    receipt_id: uuid.UUID,
    payload: ReceiptLinkRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReceiptResponse:
    """Link an uploaded receipt to an existing group expense."""
    return link_receipt_to_expense(db, group_id, receipt_id, payload.expense_id, current_user)


@router.post("/expenses/{expense_id}/receipt", response_model=ReceiptResponse)
def attach_receipt_to_expense_endpoint(
    group_id: uuid.UUID,
    expense_id: uuid.UUID,
    payload: ExpenseAttachReceiptRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReceiptResponse:
    """Link an uploaded receipt to an existing expense from the expense resource."""
    return link_receipt_to_expense(db, group_id, payload.receipt_id, expense_id, current_user)
