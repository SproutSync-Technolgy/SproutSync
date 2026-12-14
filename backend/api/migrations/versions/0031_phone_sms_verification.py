"""Add phone and TextBee SMS OTP verification columns on public.users."""

from pathlib import Path

from alembic import op

revision = "0031_phone_sms_verification"
down_revision = "0030_security_advisor_fixes"
branch_labels = None
depends_on = None


def upgrade():
    op.execute(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))


def downgrade():
    raise RuntimeError("Use forward recovery to retain SMS verification columns")
