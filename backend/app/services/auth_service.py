from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password, verify_password
from app.models.user import User
from app.schemas.auth import (
    AuthResponse,
    LoginRequest,
    RegisterRequest,
    UpdateProfileRequest,
    UserResponse,
)

AVATAR_PALETTE = [
    "#10B981",
    "#0EA5E9",
    "#6366F1",
    "#F59E0B",
    "#EC4899",
    "#14B8A6",
]


def _pick_avatar_color(email: str) -> str:
    idx = sum(ord(ch) for ch in email) % len(AVATAR_PALETTE)
    return AVATAR_PALETTE[idx]


def register_user(db: Session, payload: RegisterRequest) -> AuthResponse:
    """Register a new user with bcrypt-hashed password and return a JWT auth response."""
    existing = db.execute(select(User).where(User.email == payload.email)).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists",
        )

    user = User(
        full_name=payload.full_name,
        email=payload.email,
        password_hash=hash_password(payload.password),
        avatar_color=_pick_avatar_color(payload.email),
        default_currency=payload.default_currency,
        is_active=True,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists",
        ) from exc

    db.refresh(user)
    token = create_access_token(str(user.id))
    return AuthResponse(
        access_token=token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
    )


def authenticate_user(db: Session, payload: LoginRequest) -> AuthResponse:
    """Authenticate an existing user by email and password and issue a JWT."""
    user = db.execute(select(User).where(User.email == payload.email)).scalar_one_or_none()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive",
        )

    token = create_access_token(str(user.id))
    return AuthResponse(
        access_token=token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
    )


def update_user_profile(db: Session, user: User, payload: UpdateProfileRequest) -> UserResponse:
    """Update safe profile fields for the authenticated user."""
    if payload.full_name is not None:
        user.full_name = payload.full_name
    if payload.default_currency is not None:
        user.default_currency = payload.default_currency
    if payload.avatar_color is not None:
        user.avatar_color = payload.avatar_color

    db.add(user)
    db.commit()
    db.refresh(user)
    return UserResponse.model_validate(user)
