"""pattern history examples and lesson videos

Revision ID: 0008_pattern_history
Revises: 0007_paper_trade
Create Date: 2026-12-20
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0008_pattern_history"
down_revision: Union[str, Sequence[str], None] = "0007_paper_trade"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "pattern_history_run",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("pattern", sa.String(64), nullable=False),
        sa.Column("started_at", sa.DateTime(), nullable=False),
        sa.Column("finished_at", sa.DateTime(), nullable=True),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("hit_count", sa.Integer(), nullable=False, server_default="0"),
    )
    op.create_index("ix_pattern_history_run_pattern", "pattern_history_run", ["pattern"])
    op.create_table(
        "pattern_history_hit",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("run_id", sa.Integer(), sa.ForeignKey("pattern_history_run.id"), nullable=False),
        sa.Column("pattern", sa.String(64), nullable=False),
        sa.Column("ticker", sa.String(32), nullable=False),
        sa.Column("score", sa.Float(), nullable=False),
        sa.Column("state", sa.String(16), nullable=False),
        sa.Column("window_start", sa.Date(), nullable=False),
        sa.Column("window_end", sa.Date(), nullable=False),
        sa.Column("swings", sa.JSON(), nullable=False),
        sa.Column("shape_key", sa.String(255), nullable=False),
        sa.Column("volume_avg", sa.Float(), nullable=True),
        sa.UniqueConstraint("pattern", "ticker", "shape_key", name="uq_pattern_history_shape"),
    )
    op.create_index("ix_pattern_history_hit_run_id", "pattern_history_hit", ["run_id"])
    op.create_index("ix_pattern_history_hit_pattern", "pattern_history_hit", ["pattern"])
    op.create_index("ix_pattern_history_hit_ticker", "pattern_history_hit", ["ticker"])
    op.create_table(
        "pattern_video",
        sa.Column("pattern", sa.String(64), primary_key=True),
        sa.Column("video_id", sa.String(32), nullable=False),
        sa.Column("title", sa.String(255), nullable=False),
        sa.Column("channel", sa.String(128), nullable=False, server_default=""),
    )
    op.execute(
        sa.text(
            "INSERT INTO pattern_video (pattern, video_id, title, channel) VALUES "
            "('double_bottom', 'vU3wG90nwd4', "
            "'Double Bottom Patterns Explained: Know Your Ws in Trading', 'Stopsavingcom')"
        )
    )


def downgrade() -> None:
    op.drop_table("pattern_video")
    op.drop_index("ix_pattern_history_hit_ticker", table_name="pattern_history_hit")
    op.drop_index("ix_pattern_history_hit_pattern", table_name="pattern_history_hit")
    op.drop_index("ix_pattern_history_hit_run_id", table_name="pattern_history_hit")
    op.drop_table("pattern_history_hit")
    op.drop_index("ix_pattern_history_run_pattern", table_name="pattern_history_run")
    op.drop_table("pattern_history_run")
