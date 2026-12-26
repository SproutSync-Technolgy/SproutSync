"""Keep the Android Google PKCE callback restricted to existing staff."""

from pathlib import Path

from alembic import op

revision = "0035_mobile_google_guard"
down_revision = "0034_mobile_bff_support"
branch_labels = None
depends_on = None


def upgrade():
    op.execute(Path(__file__).with_suffix(".sql").read_text(encoding="utf-8"))


def downgrade():
    op.execute(
        "DROP TRIGGER IF EXISTS sproutsync_mobile_google_guard ON auth.flow_state"
    )
    op.execute("DROP FUNCTION IF EXISTS public.sproutsync_mobile_google_guard()")
