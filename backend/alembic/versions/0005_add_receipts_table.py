"""Add receipts table for OCR parsing and secure receipt linking

Revision ID: 0005_add_receipts_table
Revises: 0004_add_settlement_lifecycle
Create Date: 2026-12-05

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "0005_add_receipts_table"
down_revision: Union[str, None] = "0004_add_settlement_lifecycle"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "receipts",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("group_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("expense_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("uploaded_by", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("storage_key", sa.String(length=255), nullable=False),
        sa.Column("original_filename", sa.String(length=255), nullable=False),
        sa.Column("content_type", sa.String(length=80), nullable=False),
        sa.Column("file_size_bytes", sa.Integer(), nullable=False),
        sa.Column("sha256_hash", sa.String(length=64), nullable=False),
        sa.Column("confirm_idempotency_key", sa.String(length=64), nullable=True),
        sa.Column("ocr_raw_text", sa.Text(), nullable=True),
        sa.Column("ocr_confidence", sa.Numeric(precision=5, scale=2), nullable=True),
        sa.Column("ocr_error", sa.Text(), nullable=True),
        sa.Column("extracted_merchant", sa.String(length=150), nullable=True),
        sa.Column("extracted_date", sa.Date(), nullable=True),
        sa.Column("extracted_amount", sa.Numeric(precision=12, scale=2), nullable=True),
        sa.Column("extracted_line_items", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column(
            "status",
            sa.String(length=20),
            server_default=sa.text("'PARSED'"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("file_size_bytes > 0", name="ck_receipt_positive_size"),
        sa.CheckConstraint("status IN ('PARSED', 'LINKED', 'FAILED')", name="ck_receipt_status"),
        sa.ForeignKeyConstraint(["expense_id"], ["expenses.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["group_id"], ["groups.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["uploaded_by"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("group_id", "confirm_idempotency_key", name="uq_receipt_confirm_idempotency"),
        sa.UniqueConstraint("storage_key"),
    )
    op.create_index(op.f("ix_receipts_created_at"), "receipts", ["created_at"], unique=False)
    op.create_index(op.f("ix_receipts_expense_id"), "receipts", ["expense_id"], unique=False)
    op.create_index(op.f("ix_receipts_group_id"), "receipts", ["group_id"], unique=False)
    op.create_index(op.f("ix_receipts_sha256_hash"), "receipts", ["sha256_hash"], unique=False)
    op.create_index(op.f("ix_receipts_status"), "receipts", ["status"], unique=False)
    op.create_index(op.f("ix_receipts_uploaded_by"), "receipts", ["uploaded_by"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_receipts_uploaded_by"), table_name="receipts")
    op.drop_index(op.f("ix_receipts_status"), table_name="receipts")
    op.drop_index(op.f("ix_receipts_sha256_hash"), table_name="receipts")
    op.drop_index(op.f("ix_receipts_group_id"), table_name="receipts")
    op.drop_index(op.f("ix_receipts_expense_id"), table_name="receipts")
    op.drop_index(op.f("ix_receipts_created_at"), table_name="receipts")
    op.drop_table("receipts")
