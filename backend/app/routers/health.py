from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import inspect, text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.schemas.health import HealthResponse

router = APIRouter(prefix="/api", tags=["health"])

REQUIRED_TABLES = [
    "users",
    "groups",
    "group_members",
    "expenses",
    "expense_splits",
    "settlements",
    "audit_logs",
]


@router.get("/health", response_model=HealthResponse)
def health_check(db: Session = Depends(get_db)) -> HealthResponse:
    """Verify API availability, PostgreSQL connectivity, and schema tables."""
    settings = get_settings()
    try:
        db.execute(text("SELECT 1"))
        inspector = inspect(db.get_bind())
        tables = sorted(inspector.get_table_names())
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Database health check failed: {exc}",
        ) from exc

    missing = [table for table in REQUIRED_TABLES if table not in tables]
    return HealthResponse(
        status="ok" if not missing else "degraded",
        app_name=settings.app_name,
        environment=settings.app_env,
        database_connected=True,
        tables=tables,
        missing_tables=missing,
    )
