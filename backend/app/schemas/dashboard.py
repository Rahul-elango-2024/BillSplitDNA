import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import List, Optional

from pydantic import BaseModel


class DashboardGroupSnapshot(BaseModel):
    group_id: uuid.UUID
    name: str
    description: Optional[str]
    currency: str
    member_count: int
    my_role: str
    total_expenses: Decimal
    my_net_balance: Decimal


class DashboardCategorySpend(BaseModel):
    category: str
    amount: Decimal
    expense_count: int


class DashboardRecentExpense(BaseModel):
    id: uuid.UUID
    group_id: uuid.UUID
    group_name: str
    description: str
    amount: Decimal
    currency: str
    payer_name: str
    expense_date: date
    split_method: str


class DashboardRecentActivity(BaseModel):
    id: uuid.UUID
    group_id: uuid.UUID
    group_name: str
    actor_name: str
    entity_type: str
    action: str
    summary: str
    created_at: datetime


class DashboardSummaryResponse(BaseModel):
    primary_currency: str
    total_groups: int
    admin_groups: int
    total_expenses_count: int
    total_group_spending: Decimal
    total_owed_to_you: Decimal
    total_you_owe: Decimal
    net_balance: Decimal
    groups: List[DashboardGroupSnapshot]
    category_spending: List[DashboardCategorySpend]
    recent_expenses: List[DashboardRecentExpense]
    recent_activity: List[DashboardRecentActivity]
