"""Verify migration 0025 and hosted RPC/RLS with synthetic data, then roll back.

Uses the configured development database. Does not commit schema or user changes,
publish MQTT, send email, alter real-user grants or deploy an application.
"""

import importlib.util
import json
from pathlib import Path
from uuid import uuid4

from alembic.migration import MigrationContext
from alembic.operations import Operations
from app.config import settings
from sqlalchemy import create_engine, text
from sqlalchemy.exc import DBAPIError


def verify():
    engine = create_engine(settings.database_url, connect_args={"connect_timeout": 10})
    with engine.connect() as connection:
        original = connection.scalar(text("select version_num from public.alembic_version"))
        existed = connection.scalar(text("select to_regclass('public.store_listings') is not null"))
        connection.rollback()
        transaction = connection.begin()
        try:
            current = original
            for name in ("0025_store_rbac", "0026_store_directory", "0029_session_assurance"):
                path = Path(__file__).resolve().parents[1] / f"backend/api/migrations/versions/{name}.py"
                spec = importlib.util.spec_from_file_location(name, path)
                migration = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(migration)
                if current == migration.down_revision:
                    with Operations.context(MigrationContext.configure(connection)):
                        migration.upgrade()
                    current = migration.revision
            if current not in {"0026_store_directory", "0027_prototype_workflows", "0028_workspace_integrity","0029_session_assurance"}:
                raise RuntimeError("Validation requires database revision 0024 through 0029; no changes committed")

            actors = {}
            for role in ("operator", "other", "evaluator", "pending", "admin", "superadmin"):
                subject = str(uuid4())
                actor_id = connection.scalar(text("""insert into public.users(google_subject,email,display_name,role,is_active)
                    values(:sub,:email,'Synthetic store verification',:role,true) returning id"""),
                    {"sub": subject, "email": subject + "@example.invalid", "role": "operator" if role == "other" else role})
                actors[role] = (actor_id, subject)

            def role_as(role):
                connection.exec_driver_sql("RESET ROLE")
                connection.execute(text("select set_config('request.jwt.claims',:claims,true)"),
                    {"claims": json.dumps({"sub": actors[role][1], "role": "authenticated"}) if role != "anon" else json.dumps({"role": "anon"})})
                connection.exec_driver_sql("SET LOCAL ROLE anon" if role == "anon" else "SET LOCAL ROLE authenticated")

            def denied(sql, params=None):
                savepoint = connection.begin_nested()
                try:
                    connection.execute(text(sql), params or {})
                except DBAPIError:
                    savepoint.rollback()
                    return
                savepoint.rollback()
                raise AssertionError("Expected the database to reject this action")

            if current == "0029_session_assurance":
                # Evaluate both assurance branches on a synthetic rolled-back record.
                # Do not create a real account, send mail or enroll a device.
                synthetic = actors["operator"][1]
                connection.execute(text("insert into auth.users (id) values (:uid)"), {"uid": synthetic})
                connection.execute(text("insert into auth.mfa_factors (id,user_id,factor_type,status,created_at,updated_at) values (:fid,:uid,'totp','verified',now(),now())"),
                    {"fid": str(uuid4()), "uid": synthetic})
                role_as("operator")
                assert connection.scalar(text("select public.current_profile_id()")) is None
                denied("select public.ensure_assured_profile()")
                denied("select public.ensure_profile()")
                connection.execute(text("select set_config('request.jwt.claims',:claims,true)"),
                    {"claims": json.dumps({"sub": synthetic, "role": "authenticated", "aal": "aal2"})})
                assert connection.scalar(text("select public.current_profile_id()")) == actors["operator"][0]
                connection.exec_driver_sql("RESET ROLE")
                connection.execute(text("delete from auth.mfa_factors where user_id=:uid"), {"uid": synthetic})
            listing = {"store_name": "Synthetic verification store", "city": "Test city", "pickup": "Test pickup",
                "price_per_kg": 60, "min_order_kg": 1, "availability": "available", "published": True,
                "contact_email": "public-contact@example.invalid"}
            save = "select public.save_store_listing(cast(:listing as jsonb))"
            role_as("operator")
            store = connection.scalar(text(save), {"listing": json.dumps(listing)})
            store_id = store["id"]
            if current in {"0028_workspace_integrity", "0029_session_assurance"}:
                denied("select public.grant_evaluator_access(:email)", {"email": actors["pending"][1] + "@example.invalid"})
                denied("insert into public.batches(owner_id,code,seed_type,stage,status,started_at) values(:id,'INVALID','Seed','growing','active',now())", {"id": actors["operator"][0]})
                connection.exec_driver_sql("RESET ROLE")
            batch = connection.scalar(text("""insert into public.batches(owner_id,code,seed_type,stage,status,started_at)
                values(:owner,'STORE-RLS-TEST','Mung beans','growing','active',now()) returning id"""), {"owner": actors["operator"][0]})
            role_as("operator")
            for key in ("owner_id", "moderation", "id"):
                denied(save, {"listing": json.dumps({**listing, key: store_id})})
            denied(save, {"listing": json.dumps({**listing, "store_name": {"bad": "type"}})})

            for role in ("evaluator", "pending", "admin", "superadmin"):
                role_as(role)
                denied(save, {"listing": json.dumps(listing)})
                denied("select public.rate_batch_inline(:batch,5,'')", {"batch": batch})
                denied("""insert into public.batches(owner_id,code,seed_type,stage,status,started_at)
                    values(:owner,'DENIED-STORE-TEST','Mung beans','growing','active',now())""", {"owner": actors[role][0]})
            role_as("other")
            assert connection.scalar(text("select public.own_store_listing()")) is None
            assert connection.scalar(text("select count(*) from public.store_listings where id=:id"), {"id": store_id}) == 0
            denied("update public.store_listings set published=true where id=:id", {"id": store_id})

            role_as("operator")
            denied("select public.rate_batch_inline(:batch,5,'')", {"batch": batch})
            reviewer_email = actors["evaluator"][1] + "@example.invalid"
            connection.execute(text("select public.grant_evaluator_access(:email)"), {"email": reviewer_email})
            role_as("evaluator")
            if current in {"0028_workspace_integrity", "0029_session_assurance"}:
                denied("select public.rate_batch_inline(:batch,4,'Unreviewed')", {"batch": batch})
                denied("select * from public.workspace_notices")
                denied("select * from public.alert_receipts")
                denied("select * from public.report_attempts")
                connection.exec_driver_sql("RESET ROLE")
                connection.execute(text("insert into public.evaluations(evaluator_id,batch_id,rating,comments,created_at) values(:actor,:batch,4,'Independent assessment',now())"), {"actor": actors["evaluator"][0], "batch": batch})
                role_as("evaluator")
            else:
                connection.execute(text("select public.rate_batch_inline(:batch,4,'Independent test assessment')"), {"batch": batch})
            denied("select public.admin_store_listings()")

            role_as("anon")
            denied("select * from public.store_listings")
            denied("select * from public.store_moderation")
            denied("select * from public.published_store_projection")
            denied("select public.own_store_listing()")
            denied(save, {"listing": json.dumps(listing)})
            # Synthetic fixture may follow existing names; request its stable sorted page.
            directory = connection.scalar(text("select public.public_store_directory(100,0)"))
            public_store = next((s for s in directory if s["id"] == store_id), None)
            if public_store is None:
                raise AssertionError("Synthetic store must be within the verification page")
            assert public_store["rating_average"] == 4 and public_store["rating_count"] == 1
            assert not {"owner_id", "moderation", "published", "google_subject", "email"} & public_store.keys()
            assert public_store["contact_email"] == "public-contact@example.invalid"
            detail = connection.scalar(text("select public.public_store_details(:id)"), {"id": store_id})
            assert detail == public_store
            assert connection.scalar(text("select public.public_store_details('not-a-store')")) is None

            role_as("admin")
            connection.execute(text("select public.moderate_store_listing(:id,'hidden','Synthetic moderation review')"), {"id": store_id})
            role_as("operator")
            assert connection.scalar(text(save), {"listing": json.dumps(listing)})["moderation"] == "hidden"
            denied("select public.moderate_store_listing(:id,'visible','Unauthorized restoration')", {"id": store_id})
            role_as("anon")
            assert not any(s["id"] == store_id for s in connection.scalar(text("select public.public_store_directory(100,0)")))
            assert connection.scalar(text("select public.public_store_details(:id)"), {"id": store_id}) is None

            connection.exec_driver_sql("RESET ROLE")
            connection.execute(text("update public.users set is_active=false where id=:id"), {"id": actors["operator"][0]})
            role_as("operator")
            denied(save, {"listing": json.dumps(listing)})
            assert not connection.scalar(text("select public.can_view_owner(:owner)"), {"owner": actors["operator"][0]})
            print("PASS: hosted publication, contacts, ratings, role/owner checks, moderation and anonymous table denial")
        finally:
            transaction.rollback()
        assert connection.scalar(text("select version_num from public.alembic_version")) == original
        assert connection.scalar(text("select to_regclass('public.store_listings') is not null")) == existed
        print("PASS: schema revision and table presence restored; all fixtures rolled back")
    engine.dispose()


if __name__ == "__main__":
    verify()
