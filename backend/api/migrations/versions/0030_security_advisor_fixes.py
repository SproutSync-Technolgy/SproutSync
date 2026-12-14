"""Revoke public/anon execute privileges on internal trigger functions."""

from pathlib import Path

from alembic import op

revision = "0030_security_advisor_fixes"
down_revision = "0029_session_assurance"
branch_labels = None
depends_on = None


def upgrade():
    op.execute(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))


def downgrade():
    raise RuntimeError("Use forward recovery to preserve Security Advisor revocations")
