"""Private mobile receipts and notification opt-in."""
from pathlib import Path

from alembic import op

revision = "0034_mobile_bff_support"
down_revision = "0032_separate_admins_table"
branch_labels = None
depends_on = None


def upgrade():
    # 0033 is an independent SQL index script, not an Alembic revision.
    op.execute(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))


def downgrade():
    raise RuntimeError("Use forward recovery to preserve mobile receipts")
