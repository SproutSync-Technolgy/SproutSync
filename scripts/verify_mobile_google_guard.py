"""Exercise the mobile callback guard without creating accounts or persisting flows.

Run with PYTHONPATH=backend/api against a configured Supabase database with
approved grower and evaluator accounts. On revision 0034 the migration itself
is also rolled back. This never contacts Google or issues a login code.
"""

from pathlib import Path
from uuid import uuid4

from app.config import settings
from app.mobile_api import mobile_google_ready
from sqlalchemy import create_engine, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

CALLBACK = "io.sproutsync.app://login-callback/"
MIGRATION = (
    Path(__file__).resolve().parents[1]
    / "backend/api/migrations/versions/0035_mobile_google_guard.sql"
)


def try_callback(db, subject, *, referrer=CALLBACK, provider="google"):
    """Only update a freshly inserted synthetic flow, then discard it."""
    savepoint = db.begin_nested()
    try:
        flow = str(uuid4())
        db.execute(
            text("""
                INSERT INTO auth.flow_state (id, provider_type, authentication_method, referrer)
                VALUES (:id, :provider, 'oauth', :referrer)
            """),
            {"id": flow, "provider": provider, "referrer": referrer},
        )
        result = db.execute(
            text(
                "UPDATE auth.flow_state SET user_id = :subject WHERE id = :id RETURNING id"
            ),
            {"id": flow, "subject": subject},
        )
        return str(result.scalar_one()) == flow
    except DBAPIError as exc:
        if "Mobile Google sign-in requires an approved staff account" in str(exc.orig):
            return False
        raise
    finally:
        savepoint.rollback()


def main():
    engine = create_engine(
        settings.database_url,
        connect_args={"connect_timeout": 10},
        hide_parameters=True,
    )
    with Session(engine) as db:
        try:
            db.execute(text("SET LOCAL lock_timeout = '2s'"))
            if (
                db.scalar(text("SELECT version_num FROM alembic_version"))
                == "0034_mobile_bff_support"
            ):
                if mobile_google_ready(db):
                    raise RuntimeError("Google enabled before the guard migration")
                db.execute(text(MIGRATION.read_text(encoding="utf-8")))
            if not mobile_google_ready(db):
                raise RuntimeError(
                    "Mobile Google guard is missing, disabled or switched off"
                )
            for role in ("operator", "evaluator"):
                subject = db.scalar(
                    text("""
                    SELECT u.google_subject FROM public.users AS u
                    JOIN auth.users AS a ON a.id::text = u.google_subject
                    WHERE u.is_active AND u.role = :role AND a.email_confirmed_at IS NOT NULL
                    LIMIT 1
                """),
                    {"role": role},
                )
                if not subject or not try_callback(db, subject):
                    raise RuntimeError(
                        f"No approved {role} passed the mobile Google guard"
                    )
            unknown = str(uuid4())
            if try_callback(db, unknown) or try_callback(
                db, unknown, referrer=CALLBACK + "?source=app"
            ):
                raise RuntimeError("Unknown account passed the mobile Google guard")
            if not try_callback(
                db, unknown, referrer="https://example.invalid/auth/callback"
            ):
                raise RuntimeError("Mobile callback guard intercepted web registration")
            if not try_callback(db, unknown, provider="email"):
                raise RuntimeError("Mobile callback guard intercepted email recovery")
        finally:
            db.rollback()
    print(
        "PASS approved staff, unknown identity rejection, web and email exceptions. All changes rolled back."
    )


if __name__ == "__main__":
    main()
