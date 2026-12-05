import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.auth import ALLOWED_CURRENCIES

EXPENSE_CATEGORIES = [
    "Food & Dining",
    "Groceries",
    "Travel & Transport",
    "Accommodation",
    "Utilities & Bills",
    "Entertainment",
    "Shopping",
    "Healthcare",
    "General",
]


class ExpenseUserSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    email: str
    avatar_color: str


class ExpenseParticipantResponse(BaseModel):
    user_id: uuid.UUID
    full_name: str
    email: str
    avatar_color: str
    owed_amount: Decimal
    percentage: Optional[Decimal] = None
    shares: Optional[Decimal] = None


class ExpenseBaseRequest(BaseModel):
    description: str = Field(..., min_length=1, max_length=255)
    amount: Decimal = Field(..., gt=Decimal("0"))
    currency: str = Field(default="INR", min_length=3, max_length=10)
    payer_id: uuid.UUID
    participant_ids: List[uuid.UUID] = Field(..., min_length=1)
    expense_date: date
    category: Optional[str] = Field(default=None, max_length=60)
    notes: Optional[str] = Field(default=None, max_length=1000)

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Expense description cannot be empty")
        return cleaned

    @field_validator("amount")
    @classmethod
    def validate_amount_precision(cls, value: Decimal) -> Decimal:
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

    @field_validator("participant_ids")
    @classmethod
    def validate_unique_participants(cls, value: List[uuid.UUID]) -> List[uuid.UUID]:
        if len(value) == 0:
            raise ValueError("At least one participant is required")
        if len(set(value)) != len(value):
            raise ValueError("Participant IDs must be unique")
        return value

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


class ExpenseCreateRequest(ExpenseBaseRequest):
    pass


class ExpenseUpdateRequest(ExpenseBaseRequest):
    pass


class ExpenseResponse(BaseModel):
    id: uuid.UUID
    group_id: uuid.UUID
    group_name: Optional[str] = None
    description: str
    merchant: Optional[str] = None
    receipt_id: Optional[uuid.UUID] = None
    amount: Decimal
    currency: str
    payer_id: uuid.UUID
    payer: ExpenseUserSummary
    created_by: uuid.UUID
    creator: ExpenseUserSummary
    expense_date: date
    category: Optional[str]
    notes: Optional[str]
    split_method: str
    participant_ids: List[uuid.UUID]
    participants: List[ExpenseParticipantResponse]
    created_at: datetime
    updated_at: datetime


class ExpenseListResponse(BaseModel):
    items: List[ExpenseResponse]
    total: int
    page: int
    page_size: int
    total_amount: Decimal
