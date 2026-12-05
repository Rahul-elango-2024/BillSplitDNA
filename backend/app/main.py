from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.routers.auth import router as auth_router
from app.routers.balances import router as balances_router
from app.routers.dashboard import router as dashboard_router
from app.routers.expenses import router as expenses_router
from app.routers.groups import router as groups_router
from app.routers.health import router as health_router
from app.routers.history import router as history_router
from app.routers.receipts import router as receipts_router
from app.routers.settlements import router as settlements_router
from app.routers.splits import router as splits_router

settings = get_settings()

app = FastAPI(
    title=settings.app_name,
    version="0.1.0",
    description="Smart Group Expense Management & Settlement Platform",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
app.include_router(auth_router)
app.include_router(groups_router)
app.include_router(expenses_router)
app.include_router(splits_router)
app.include_router(balances_router)
app.include_router(settlements_router)
app.include_router(receipts_router)
app.include_router(history_router)
app.include_router(dashboard_router)
