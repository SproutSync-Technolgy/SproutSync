"""Close legacy writes and persist recipient-scoped activity."""
from pathlib import Path
from alembic import op

revision = "0028_workspace_integrity"
down_revision = "0027_prototype_workflows"
branch_labels = None
depends_on = None


def upgrade():
    op.execute(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))


def downgrade():
    raise RuntimeError("Use forward recovery to preserve read receipts and access restrictions")
