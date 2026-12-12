"""Separate staff roles and add explicitly published grower stores."""

from pathlib import Path
from alembic import op

revision = "0025_store_rbac"
down_revision = "0024_telemetry_history_compat"
branch_labels = None
depends_on = None


def upgrade():
    op.execute(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))


def downgrade():
    # Keep publication/audit records and hardened permissions. Roll back clients
    # first and use a forward migration for schema recovery; never widen roles.
    raise RuntimeError("0025 requires forward recovery; publication history and role hardening must be retained")
