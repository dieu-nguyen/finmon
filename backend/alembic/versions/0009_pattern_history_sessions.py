"""sessions after a stored pattern history hit

Revision ID: 0009_pattern_history_sessions
Revises: 0008_pattern_history
Create Date: 2026-12-20
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0009_pattern_history_sessions"
down_revision: Union[str, Sequence[str], None] = "0008_pattern_history"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "pattern_history_hit",
        sa.Column("sessions_after", sa.Integer(), nullable=False, server_default="0"),
    )


def downgrade() -> None:
    op.drop_column("pattern_history_hit", "sessions_after")
