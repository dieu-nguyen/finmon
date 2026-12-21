"""store one lesson video for each named pattern

Revision ID: 0011_pattern_lesson_videos
Revises: 0010_pattern_history_picked
Create Date: 2026-12-20
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0011_pattern_lesson_videos"
down_revision: Union[str, Sequence[str], None] = "0010_pattern_history_picked"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

VIDEOS = (
    ("double_top", "EGKQ9iIYshI", "Double Top Patterns Explained: Spotting M Tops in Trading | FREE Technical Analysis Course", "Stopsavingcom"),
    ("head_and_shoulders", "CmdT0MOXhS8", "Head and Shoulders Pattern Explained: Rules, Entries & Measured Moves", "Verified Investing"),
    ("inverse_head_and_shoulders", "gNiQk6dKaX4", "This Pattern Predicts Trend Reversals Before They Happen | Inverse Head & Shoulder", "Strike Money"),
    ("triple_top", "po0lcgNHb5s", "Triple Top Pattern: What is it and How to Trade it [Forex Chart Patterns]", "ForexSignals TV"),
    ("triple_bottom", "_8e-auSVTJw", "Trading Reversal Patterns: Double & Triple Tops and Bottoms", "ADSS"),
    ("bull_flag", "l0vkRqTVIVI", "How to Use Bull Flag Entries and Price Targets", "Charles Schwab"),
    ("bear_flag", "wll315CKXvk", "Master the Bull & Bear Flag Pattern (Entry, Stop Loss & Targets)", "Mind Math Money"),
    ("bull_pennant", "vHcpgk9eVnY", "Bull and Bear Flag, Bullish and Bearish Pennant Explained", "Looking at the Markets"),
    ("bear_pennant", "1UDs2Mxopls", "Part I. Continuation Patterns in Forex Trading", "ADSS"),
    ("ascending_triangle", "4yQ-6eNbBxE", "How to Trade the Ascending Triangle Chart Pattern - Technical Analysis - ETH", "Mitch Ray"),
    ("descending_triangle", "WcdMZClKEAU", "Descending Triangle Pattern – How to Find and Trade It", "Earn2Trade"),
    ("symmetrical_triangle", "Moju70OxTeo", "You Can Master Trading Chart Patterns - Ultimate Free Video Guide", "NetPicks Smart Trading Made Simple"),
    ("cup_and_handle", "9HHfYUbQQQA", "Chart Patterns: Cup With Handle", "Investor's Business Daily"),
    ("rectangle", "vKuhxyBxqsI", "Learn Technical Analysis, Episode 9: Chart Patterns Explained (Head and Shoulders, Double Bottom)", "TechAnalyzer Pro"),
    ("rounding_bottom", "vlm57b4OXh0", "In depth study of Rounding Bottom | Lets Get Technical Ep-62", "Kavita Agrawal CMT CFA"),
    ("rounding_top", "9Oc_UG0jCfU", "Rounding Top & Bottom Pattern", "Arif Hala"),
    ("falling_wedge", "nsx8w721RDI", "Chart Masters - Falling Wedge", "SBI Securities"),
    ("rising_wedge", "ylK9VCQklG0", "Identifying and Trading Rising Wedge Patterns for Market Reversals", "COLDMONEY INVEST"),
    ("broadening", "AkqexuhtWZI", "Broadening Wedge or Megaphone Pattern - Live trade!", "FXIGOR"),
    ("ascending_channel", "yeK3cJ-SRhU", "Lecture79 | Ascending Channel Pattern by Dr.M.RAJA SEKAR | Ascending Channel Pattern", "Rajasekhar Classes"),
    ("descending_channel", "RhSgJEeamkE", "Channel Trading: Trading within the Channel or After the Channel Break?", "Sasha the Options Coach"),
)


def upgrade() -> None:
    rows = ", ".join(
        "("
        + ", ".join("'" + value.replace("'", "''") + "'" for value in row)
        + ")"
        for row in VIDEOS
    )
    op.execute(sa.text("INSERT INTO pattern_video (pattern, video_id, title, channel) VALUES " + rows))


def downgrade() -> None:
    names = ", ".join("'" + row[0] + "'" for row in VIDEOS)
    op.execute(sa.text(f"DELETE FROM pattern_video WHERE pattern IN ({names})"))
