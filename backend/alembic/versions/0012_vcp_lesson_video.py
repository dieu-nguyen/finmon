"""store the volatility contraction lesson video

Revision ID: 0012_vcp_lesson_video
Revises: 0011_pattern_lesson_videos
Create Date: 2026-12-21
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0012_vcp_lesson_video"
down_revision: Union[str, Sequence[str], None] = "0011_pattern_lesson_videos"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

VIDEO = (
    "volatility_contraction",
    "J96GL9SJhN8",
    "#1 Minervini Volatility Contraction Pattern Video + Sell Rules",
    "Jack Corsellis",
)


def upgrade() -> None:
    pattern, video_id, title, channel = (value.replace("'", "''") for value in VIDEO)
    op.execute(
        sa.text(
            "INSERT INTO pattern_video (pattern, video_id, title, channel) "
            f"VALUES ('{pattern}', '{video_id}', '{title}', '{channel}')"
        )
    )


def downgrade() -> None:
    op.execute(sa.text("DELETE FROM pattern_video WHERE pattern = 'volatility_contraction'"))
