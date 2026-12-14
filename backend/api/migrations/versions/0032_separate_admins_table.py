"""Separate administrators into dedicated public.admins table with mandatory aal2."""

from pathlib import Path

from alembic import op

revision = "0032_separate_admins_table"
down_revision = "0031_phone_sms_verification"
branch_labels = None
depends_on = None


def upgrade():
    op.execute(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))


def downgrade():
    raise RuntimeError("Use forward recovery to preserve admin table isolation")
