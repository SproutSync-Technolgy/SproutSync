"""Share an allowlisted public projection across paginated and direct store reads."""

from pathlib import Path
from alembic import op

revision = "0026_store_directory"
down_revision = "0025_store_rbac"
branch_labels = None
depends_on = None


def upgrade():
    op.execute(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))


def downgrade():
    raise RuntimeError("Roll back clients first and use forward recovery for public projection contracts")
