import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import List, Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator

from app.schemas.auth import ALLOWED_CURRENCIES


class ReceiptLineItem(BaseModel):
    description: str
    amount: Decimal


class ReceiptResponse(BaseModel):
    id: uuid.UUID
    group_id: uuid.UUID
    expense_id: Optional[uuid.UUID] = None
    uploaded_by: uuid.UUID
    uploader_name: str
    original_filename: str
    content_type: str
    file_size_bytes: int
    ocr_raw_text: Optional[str] = None
    ocr_confidence: Optional[Decimal] = None
    ocr_error: Optional[str] = None
    extracted_merchant: Optional[str] = None
    extracted_date: Optional[date] = None
    extracted_amount: Optional[Decimal] = None
    extracted_line_items: List[ReceiptLineItem] = Field(default_factory=list)
    status: Literal["PARSED", "LINKED", "FAILED"]
    created_at: datetime
    updated_at: datetime


class ReceiptListResponse(BaseModel):
    items: List[ReceiptResponse]
    total: int
    page: int
    page_size: int


class ReceiptConfirmExpenseRequest(BaseModel):
    description: str = Field(..., min_length=1, max_length=255)
    merchant: Optional[str] = Field(default=None, max_length=150)
    amount: Decimal = Field(..., gt=Decimal("0"))
    currency: str = Field(default="INR", min_length=3, max_length=10)
    payer_id: uuid.UUID
    expense_date: date
    category: Optional[str] = Field(default=None, max_length=60)
    notes: Optional[str] = Field(default=None, max_length=1000)
    split_method: Literal["equal", "exact", "percentage", "shares"] = "equal"
    participant_ids: Optional[List[uuid.UUID]] = None
    allocations: Optional[List[dict]] = None
    idempotency_key: Optional[str] = Field(default=None, max_length=64)

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Expense description cannot be empty")
        return cleaned

    @field_validator("merchant")
    @classmethod
    def normalize_merchant(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("amount")
    @classmethod
    def validate_amount(cls, value: Decimal) -> Decimal:
        if not value.is_finite():
            raise ValueError("Amount must be a finite decimal number")
        if value <= Decimal("0"):
            raise ValueError("Amount must be greater than zero")
        exponent = value.as_tuple().exponent
        if isinstance(exponent, int) and exponent < -2:
            raise ValueError("Amount cannot have more than 2 decimal places")
        return value.quantize(Decimal("0.01"))

    @field_validator("currency")
    @classmethod
    def validate_currency(cls, value: str) -> str:
        code = value.strip().upper()
        if code not in ALLOWED_CURRENCIES:
            raise ValueError(f"Currency must be one of: {', '.join(sorted(ALLOWED_CURRENCIES))}")
        return code

    @field_validator("category")
    @classmethod
    def normalize_category(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("notes")
    @classmethod
    def normalize_notes(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("idempotency_key")
    @classmethod
    def normalize_idempotency(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def validate_split_shape(self) -> "ReceiptConfirmExpenseRequest":
        if self.split_method == "equal":
            if not self.participant_ids or len(self.participant_ids) == 0:
                raise ValueError("At least one participant is required for equal split")
            if len(set(self.participant_ids)) != len(self.participant_ids):
                raise ValueError("Participant IDs must be unique")
        else:
            if not self.allocations or len(self.allocations) == 0:
                raise ValueError(f"allocations is required for {self.split_method} split")
        return self


class ReceiptLinkRequest(BaseModel):
    expense_id: uuid.UUID
