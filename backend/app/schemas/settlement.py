import uuid
from datetime import datetime
from decimal import Decimal
from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class SettlementUserSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    email: str
    avatar_color: str


class SettlementCreateRequest(BaseModel):
    from_user_id: uuid.UUID
    to_user_id: uuid.UUID
    amount: Decimal = Field(..., gt=Decimal("0"))
    notes: Optional[str] = Field(default=None, max_length=255)
    idempotency_key: Optional[str] = Field(default=None, max_length=64)

    @field_validator("amount")
    @classmethod
    def validate_amount(cls, value: Decimal) -> Decimal:
        if not value.is_finite():
            raise ValueError("Settlement amount must be a finite Decimal")
        if value <= Decimal("0"):
            raise ValueError("Settlement amount must be greater than zero")
        exponent = value.as_tuple().exponent
        if isinstance(exponent, int) and exponent < -2:
            raise ValueError("Settlement amount cannot have more than 2 decimal places")
        return value.quantize(Decimal("0.01"))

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
    def validate_distinct_users(self) -> "SettlementCreateRequest":
        if self.from_user_id == self.to_user_id:
            raise ValueError("Sender and receiver must be different group members")
        return self


class SettlementResponse(BaseModel):
    id: uuid.UUID
    group_id: uuid.UUID
    from_user_id: uuid.UUID
    from_user: SettlementUserSummary
    to_user_id: uuid.UUID
    to_user: SettlementUserSummary
    amount: Decimal
    currency: str
    status: Literal["PENDING", "COMPLETED", "CANCELLED"]
    notes: Optional[str]
    created_by: uuid.UUID
    creator: SettlementUserSummary
    completed_by: Optional[uuid.UUID] = None
    completer: Optional[SettlementUserSummary] = None
    created_at: datetime
    completed_at: Optional[datetime] = None
    cancelled_at: Optional[datetime] = None


class SettlementListResponse(BaseModel):
    items: List[SettlementResponse]
    total: int
    page: int
    page_size: int
