"""Add currency and notes columns to expenses, make category nullable

Revision ID: 0003_add_expense_currency_notes
Revises: 0002_add_user_is_active
Create Date: 2026-12-05

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "0003_add_expense_currency_notes"
down_revision: Union[str, None] = "0002_add_user_is_active"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "expenses",
        sa.Column(
            "currency",
            sa.String(length=10),
            nullable=False,
            server_default=sa.text("'INR'"),
        ),
    )
    op.add_column("expenses", sa.Column("notes", sa.Text(), nullable=True))
    op.alter_column("expenses", "category", existing_type=sa.String(length=60), nullable=True)


def downgrade() -> None:
    op.alter_column("expenses", "category", existing_type=sa.String(length=60), nullable=False)
    op.drop_column("expenses", "notes")
    op.drop_column("expenses", "currency")
