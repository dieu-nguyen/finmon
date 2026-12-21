"""mark the pattern history rows shown on the lesson

Revision ID: 0010_pattern_history_picked
Revises: 0009_pattern_history_sessions
Create Date: 2026-12-20
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0010_pattern_history_picked"
down_revision: Union[str, Sequence[str], None] = "0009_pattern_history_sessions"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "pattern_history_hit",
        sa.Column("is_picked", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.create_index(
        "ix_pattern_history_hit_picked",
        "pattern_history_hit",
        ["pattern", "is_picked"],
    )


def downgrade() -> None:
    op.drop_index("ix_pattern_history_hit_picked", table_name="pattern_history_hit")
    op.drop_column("pattern_history_hit", "is_picked")
