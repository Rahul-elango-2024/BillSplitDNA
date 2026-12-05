import uuid
from decimal import Decimal
from typing import List, Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator


class ExactAllocationInput(BaseModel):
    user_id: uuid.UUID
    amount: Decimal

    @field_validator("amount")
    @classmethod
    def validate_amount(cls, value: Decimal) -> Decimal:
        if not value.is_finite():
            raise ValueError("Amount must be finite")
        if value < Decimal("0"):
            raise ValueError("Amount cannot be negative")
        exponent = value.as_tuple().exponent
        if isinstance(exponent, int) and exponent < -2:
            raise ValueError("Amount cannot exceed 2 decimal places")
        return value.quantize(Decimal("0.01"))


class PercentageAllocationInput(BaseModel):
    user_id: uuid.UUID
    percentage: Decimal

    @field_validator("percentage")
    @classmethod
    def validate_percentage(cls, value: Decimal) -> Decimal:
        if not value.is_finite():
            raise ValueError("Percentage must be finite")
        if value < Decimal("0") or value > Decimal("100"):
            raise ValueError("Percentage must be between 0 and 100")
        exponent = value.as_tuple().exponent
        if isinstance(exponent, int) and exponent < -4:
            raise ValueError("Percentage cannot exceed 4 decimal places")
        return value


class ShareAllocationInput(BaseModel):
    user_id: uuid.UUID
    shares: Decimal

    @field_validator("shares")
    @classmethod
    def validate_shares(cls, value: Decimal) -> Decimal:
        if not value.is_finite():
            raise ValueError("Shares must be finite")
        if value <= Decimal("0"):
            raise ValueError("Shares must be greater than zero")
        exponent = value.as_tuple().exponent
        if isinstance(exponent, int) and exponent < -4:
            raise ValueError("Shares cannot exceed 4 decimal places")
        return value


class SplitSaveRequest(BaseModel):
    split_method: Literal["equal", "exact", "percentage", "shares"]
    participant_ids: Optional[List[uuid.UUID]] = None
    allocations: Optional[List[dict]] = None

    @model_validator(mode="after")
    def validate_shape(self) -> "SplitSaveRequest":
        if self.split_method == "equal":
            if not self.participant_ids or len(self.participant_ids) == 0:
                raise ValueError("participant_ids is required for equal split")
            if len(set(self.participant_ids)) != len(self.participant_ids):
                raise ValueError("Duplicate participants are not allowed")
        else:
            if not self.allocations or len(self.allocations) == 0:
                raise ValueError(f"allocations is required for {self.split_method} split")
        return self


class SplitAllocationResponse(BaseModel):
    user_id: uuid.UUID
    full_name: str
    email: str
    avatar_color: str
    owed_amount: Decimal
    percentage: Optional[Decimal] = None
    shares: Optional[Decimal] = None


class ExpenseSplitSummaryResponse(BaseModel):
    expense_id: uuid.UUID
    group_id: uuid.UUID
    description: str
    currency: str
    expense_amount: Decimal
    split_method: str
    participant_count: int
    total_allocated: Decimal
    remaining_amount: Decimal
    is_reconciled: bool
    allocations: List[SplitAllocationResponse] = Field(default_factory=list)
