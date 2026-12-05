import uuid
from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.schemas.auth import ALLOWED_CURRENCIES


class GroupCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    description: Optional[str] = Field(default=None, max_length=1000)
    currency: str = Field(default="USD", min_length=3, max_length=10)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Group name must be at least 2 characters long")
        return cleaned

    @field_validator("description")
    @classmethod
    def normalize_description(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("currency")
    @classmethod
    def validate_currency(cls, value: str) -> str:
        code = value.strip().upper()
        if code not in ALLOWED_CURRENCIES:
            raise ValueError(f"Currency must be one of: {', '.join(sorted(ALLOWED_CURRENCIES))}")
        return code


class GroupUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    description: Optional[str] = Field(default=None, max_length=1000)
    currency: Optional[str] = Field(default=None, min_length=3, max_length=10)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Group name must be at least 2 characters long")
        return cleaned

    @field_validator("description")
    @classmethod
    def normalize_description(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("currency")
    @classmethod
    def validate_currency(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        code = value.strip().upper()
        if code not in ALLOWED_CURRENCIES:
            raise ValueError(f"Currency must be one of: {', '.join(sorted(ALLOWED_CURRENCIES))}")
        return code


class AddMemberRequest(BaseModel):
    """Add an existing registered user to a group. Role is always assigned server-side."""

    email: EmailStr

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class GroupCreatorResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    email: EmailStr
    avatar_color: str


class GroupMemberResponse(BaseModel):
    user_id: uuid.UUID
    full_name: str
    email: EmailStr
    avatar_color: str
    role: str
    joined_at: datetime


class GroupSummaryResponse(BaseModel):
    id: uuid.UUID
    name: str
    description: Optional[str]
    currency: str
    created_by: uuid.UUID
    created_at: datetime
    updated_at: datetime
    member_count: int
    my_role: str


class GroupDetailResponse(BaseModel):
    id: uuid.UUID
    name: str
    description: Optional[str]
    currency: str
    created_by: uuid.UUID
    creator: GroupCreatorResponse
    my_role: str
    member_count: int
    created_at: datetime
    updated_at: datetime
    members: List[GroupMemberResponse]
