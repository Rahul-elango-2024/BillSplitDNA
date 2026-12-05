"""Add lifecycle status, timestamps, and idempotency key to settlements

Revision ID: 0004_add_settlement_lifecycle
Revises: 0003_add_expense_currency_notes
Create Date: 2026-12-05

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "0004_add_settlement_lifecycle"
down_revision: Union[str, None] = "0003_add_expense_currency_notes"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "settlements",
        sa.Column(
            "status",
            sa.String(length=20),
            nullable=False,
            server_default=sa.text("'PENDING'"),
        ),
    )
    op.add_column(
        "settlements",
        sa.Column("idempotency_key", sa.String(length=64), nullable=True),
    )
    op.add_column(
        "settlements",
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    )
    op.add_column(
        "settlements",
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "settlements",
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "settlements",
        sa.Column("completed_by", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_foreign_key(
        "fk_settlements_completed_by_users",
        "settlements",
        "users",
        ["completed_by"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_check_constraint(
        "ck_settlement_status",
        "settlements",
        "status IN ('PENDING', 'COMPLETED', 'CANCELLED')",
    )
    op.create_unique_constraint(
        "uq_settlement_group_idempotency",
        "settlements",
        ["group_id", "idempotency_key"],
    )
    op.create_index(op.f("ix_settlements_status"), "settlements", ["status"], unique=False)
    op.create_index(op.f("ix_settlements_created_at"), "settlements", ["created_at"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_settlements_created_at"), table_name="settlements")
    op.drop_index(op.f("ix_settlements_status"), table_name="settlements")
    op.drop_constraint("uq_settlement_group_idempotency", "settlements", type_="unique")
    op.drop_constraint("ck_settlement_status", "settlements", type_="check")
    op.drop_constraint("fk_settlements_completed_by_users", "settlements", type_="foreignkey")
    op.drop_column("settlements", "completed_by")
    op.drop_column("settlements", "cancelled_at")
    op.drop_column("settlements", "completed_at")
    op.drop_column("settlements", "created_at")
    op.drop_column("settlements", "idempotency_key")
    op.drop_column("settlements", "status")
