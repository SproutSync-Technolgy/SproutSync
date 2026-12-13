"""Require the enrolled second factor at profile and RLS entry points."""
from pathlib import Path
from alembic import op

revision = "0029_session_assurance"
down_revision = "0028_workspace_integrity"
branch_labels = None
depends_on = None


def upgrade():
    op.execute(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))


def downgrade():
    raise RuntimeError("Use forward recovery to retain enrolled-factor protection")
