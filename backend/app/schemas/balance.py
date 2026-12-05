import uuid
from decimal import Decimal
from typing import List, Literal

from pydantic import BaseModel


class MemberBalanceItem(BaseModel):
    user_id: uuid.UUID
    full_name: str
    email: str
    avatar_color: str
    total_paid: Decimal
    total_share: Decimal
    repayments_sent: Decimal
    repayments_received: Decimal
    net_balance: Decimal
    status: Literal["creditor", "debtor", "settled"]


class GroupBalancesResponse(BaseModel):
    group_id: uuid.UUID
    group_name: str
    currency: str
    total_group_expenses: Decimal
    unsplit_expense_count: int
    unsplit_expense_amount: Decimal
    member_count: int
    net_balance_sum: Decimal
    is_reconciled: bool
    members: List[MemberBalanceItem]


class GroupBalanceSummaryResponse(BaseModel):
    group_id: uuid.UUID
    currency: str
    total_expenses: Decimal
    total_paid: Decimal
    total_allocated: Decimal
    total_completed_settlements: Decimal
    total_outstanding_debt: Decimal
    total_outstanding_credit: Decimal
    unsplit_expense_count: int
    unsplit_expense_amount: Decimal
    net_balance_sum: Decimal
    reconciliation_status: Literal["RECONCILED", "MISMATCH"]


class DebtSuggestionItem(BaseModel):
    from_user_id: uuid.UUID
    from_user_name: str
    from_avatar_color: str
    to_user_id: uuid.UUID
    to_user_name: str
    to_avatar_color: str
    amount: Decimal
    currency: str
    status: Literal["SUGGESTED"] = "SUGGESTED"


class GroupDebtsResponse(BaseModel):
    group_id: uuid.UUID
    currency: str
    total_outstanding_debt: Decimal
    is_settled: bool
    note: str
    suggestions: List[DebtSuggestionItem]
