"""Verify staff workflows on the configured PostgreSQL database inside an outer rollback.

Schema, synthetic records, roles and business changes are rolled back. PostgreSQL
sequences may advance. No email, MQTT command or real-user update is performed.
"""
import importlib.util
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4

from alembic.migration import MigrationContext
from alembic.operations import Operations
from app.config import settings
from app.models import Batch, Device, EvaluatorAccess, User, WorkflowRecord
from app.workflows import SANITATION, ActionInput, perform, state
from sqlalchemy import create_engine, select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session


def verify():
    engine = create_engine(settings.database_url, connect_args={"connect_timeout": 10})
    with engine.connect() as connection:
        original = connection.scalar(text("select version_num from public.alembic_version"))
        existed = connection.scalar(text("select to_regclass('public.workflow_records') is not null"))
        connection.rollback()
        outer = connection.begin()
        try:
            if original == "0026_store_directory":
                path = Path(__file__).resolve().parents[1] / "backend/api/migrations/versions/0027_prototype_workflows.py"
                spec = importlib.util.spec_from_file_location("prototype_migration", path)
                migration = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(migration)
                with Operations.context(MigrationContext.configure(connection)):
                    migration.upgrade()
            elif original not in {
                "0027_prototype_workflows", "0028_workspace_integrity",
                "0029_session_assurance", "0030_security_advisor_fixes",
                "0031_phone_sms_verification", "0032_separate_admins_table",
                "0034_mobile_bff_support", "0035_mobile_google_guard",
            }:
                raise RuntimeError("Expected a supported workflow revision from 0026 through 0035. No changes committed.")
            if original in {"0026_store_directory", "0027_prototype_workflows"}:
                path = Path(__file__).resolve().parents[1] / "backend/api/migrations/versions/0028_workspace_integrity.sql"
                connection.exec_driver_sql(path.read_text(encoding="utf-8").replace("%", "%%"))
            with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
                actors = {}
                for label, role in [("grower", "operator"), ("qa", "evaluator")]:
                    ident = str(uuid4())
                    actor = User(google_subject=ident, email=f"{ident}@example.invalid", display_name="Synthetic workflow verification", role=role, is_active=True)
                    db.add(actor)
                    db.flush()
                    actors[label] = actor
                device = Device(owner_id=actors["grower"].id, name="Synthetic offline chamber", serial_number=f"VERIFY-{uuid4().hex[:20]}", status="offline", is_demo=False)
                db.add(device)
                db.add(EvaluatorAccess(owner_id=actors["grower"].id, evaluator_id=actors["qa"].id, evaluator_email=actors["qa"].email))
                db.commit()

                def run(actor, name, *args):
                    return perform(name, ActionInput(args=list(args)), actors[actor], db)

                started = run("grower", "startBatch", {"tray": 1, "seedKg": 1, "seedLot": "VERIFY-LOT", "profileId": "", "notes": "Synthetic rollback-only test"})
                batch_id = int(started["id"])
                run("grower", "beginGrowing", str(batch_id))
                run("grower", "markReady", str(batch_id))
                check = run("grower", "requestEvaluation", str(batch_id), None, "Synthetic independent assessment")["id"]
                run("qa", "claimEvaluation", check)
                run("qa", "submitEvaluation", check, {"rating": 4, "criteria": {key: 4 for key in ["Appearance & color", "Length & uniformity", "Freshness & odor", "Texture & crispness"]}, "observations": "Synthetic sample verification only", "photo": False})
                assert state(actors["grower"], db)["evaluations"][0]["status"] == "completed"
                inbox = state(actors["grower"], db)["notices"]
                assert inbox and inbox[0]["kind"] == "evaluation"
                run("grower", "markNotices", [inbox[0]["id"]])
                assert state(actors["grower"], db)["notices"][0]["readBy"]
                run("grower", "revokeEvaluator", actors["qa"].id)
                assert not state(actors["qa"], db)["evaluations"]
                batch = db.get(Batch, batch_id)
                batch.started_at = datetime.now(UTC) - timedelta(days=4)
                db.commit()
                run("grower", "recordHarvest", str(batch_id), {"marketableKg": 3, "rejectedKg": 0.1, "reason": "Synthetic test", "at": (datetime.now(UTC) - timedelta(seconds=1)).isoformat()})
                run("grower", "recordSanitation", str(batch_id), list(SANITATION))
                db.refresh(batch)
                assert batch.status == "archived"
                assert db.scalar(select(WorkflowRecord).where(WorkflowRecord.batch_id == batch_id, WorkflowRecord.kind == "batch")).payload["sanitation"]["checklist"]
                db.commit()
            for database_role in ("anon", "authenticated"):
                point = connection.begin_nested()
                try:
                    connection.exec_driver_sql(f"SET LOCAL ROLE {database_role}")
                    connection.execute(text("select * from public.workflow_records limit 1"))
                except DBAPIError as error:
                    point.rollback()
                    if getattr(error.orig, "sqlstate", None) != "42501":
                        raise
                else:
                    point.rollback()
                    raise AssertionError("Direct workflow-table access must be denied")
            print("PASS: real PostgreSQL migration, tray lifecycle, independent quality, server scope and direct-table denial")
        finally:
            outer.rollback()
        assert connection.scalar(text("select version_num from public.alembic_version")) == original
        assert connection.scalar(text("select to_regclass('public.workflow_records') is not null")) == existed
        print("PASS: original schema revision and table presence restored; synthetic records rolled back")
    engine.dispose()


if __name__ == "__main__":
    verify()
