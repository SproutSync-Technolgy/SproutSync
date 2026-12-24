"""Phase 1 verification: dedicated public.admins isolation, mandatory aal2, admin invite, and strict CORS."""

import base64
import json
from datetime import UTC, datetime
from io import StringIO
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from alembic import command
from alembic.config import Config
from fastapi.security import HTTPAuthorizationCredentials
from fastapi.testclient import TestClient
from pydantic_settings import SettingsConfigDict
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.auth import get_admin_bootstrap, get_current_admin, get_current_user
from app.config import Settings, settings
from app.db import Base, get_db
from app.main import app
from app.models import (
    ActivityLog,
    Admin,
    AdminAlertReceipt,
    Alert,
    Device,
    StoreListing,
    StoreModeration,
    User,
    WorkflowRecord,
    WorkspaceNotice,
)


class IsolatedSettings(Settings):
    model_config = SettingsConfigDict(env_file=None, env_file_encoding="utf-8-sig", extra="ignore")


def _make_jwt(subject: str, aal: str = "aal1") -> str:
    claims = json.dumps({"sub": subject, "aal": aal}).encode()
    payload = base64.urlsafe_b64encode(claims).decode().rstrip("=")
    return f"header.{payload}.signature"


@pytest.fixture
def isolated_db():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        yield db
    engine.dispose()


@pytest.mark.anyio
async def test_admin_requires_enrolled_and_verified_aal2_and_never_creates_user_row(isolated_db, monkeypatch):
    monkeypatch.setattr(settings, "supabase_url", "https://example.supabase.co")
    monkeypatch.setattr(settings, "supabase_anon_key", "anon-key")

    admin = Admin(
        auth_user_id="admin-uuid-1",
        email="root@sproutsync.test",
        display_name="Root Admin",
        first_name="Root",
        last_name="Admin",
        admin_level="superadmin",
        is_active=True,
    )
    isolated_db.add(admin)
    isolated_db.commit()

    def _mock_user_response(factors: list[dict]):
        res = MagicMock()
        res.status_code = 200
        res.json.return_value = {
            "id": "admin-uuid-1",
            "email": "root@sproutsync.test",
            "email_confirmed_at": "2026-01-01T00:00:00Z",
            "factors": factors,
            "app_metadata": {"provider": "email", "providers": ["email"]},
        }
        res.raise_for_status = MagicMock()
        return res

    # 1. Unenrolled admin (0 factors) MUST be blocked with 403 (no MFA bypass!)
    creds_aal1 = HTTPAuthorizationCredentials(scheme="Bearer", credentials=_make_jwt("admin-uuid-1", "aal1"))
    with patch("httpx.AsyncClient.get", new_callable=AsyncMock, return_value=_mock_user_response([])):
        from fastapi import HTTPException

        with pytest.raises(HTTPException) as exc_unenrolled:
            await get_current_user(credentials=creds_aal1, db=isolated_db)
        assert exc_unenrolled.value.status_code == 403
        assert "Enroll" in exc_unenrolled.value.detail

        # Bootstrap dependency DOES allow reading MFA enrollment state for /api/v1/admin/me
        boot = await get_admin_bootstrap(credentials=creds_aal1, db=isolated_db)
        assert isinstance(boot, Admin)
        assert getattr(boot, "_auth_mfa_enrolled") is False
        assert getattr(boot, "_auth_aal") == "aal1"

    # 2. Enrolled admin presenting aal1 token MUST be blocked with 403
    verified_factors = [{"id": "totp-1", "status": "verified"}]
    with patch("httpx.AsyncClient.get", new_callable=AsyncMock, return_value=_mock_user_response(verified_factors)):
        from fastapi import HTTPException

        with pytest.raises(HTTPException) as exc_aal1:
            await get_current_user(credentials=creds_aal1, db=isolated_db)
        assert exc_aal1.value.status_code == 403
        assert "Verify" in exc_aal1.value.detail

    # 3. Enrolled admin presenting aal2 token succeeds, returns Admin, creates ZERO users rows
    creds_aal2 = HTTPAuthorizationCredentials(scheme="Bearer", credentials=_make_jwt("admin-uuid-1", "aal2"))
    with patch("httpx.AsyncClient.get", new_callable=AsyncMock, return_value=_mock_user_response(verified_factors)):
        principal = await get_current_user(credentials=creds_aal2, db=isolated_db)
        assert isinstance(principal, Admin)
        assert principal.id == admin.id
        assert principal.mfa_enrolled_at is not None
        assert isolated_db.scalars(select(User)).all() == []


@pytest.mark.anyio
async def test_auth_me_reports_real_providers_has_password_and_honest_sms_vs_email_flags(isolated_db, monkeypatch):
    monkeypatch.setattr(settings, "supabase_url", "https://example.supabase.co")
    monkeypatch.setattr(settings, "supabase_anon_key", "anon-key")

    google_user = User(
        google_subject="google-only-uuid",
        email="grower.google@example.test",
        display_name="Google Grower",
        role="operator",
        registration_provider="google",
        onboarding_email_verified_at=datetime.now(UTC),
        is_active=True,
    )
    sms_grower = User(
        google_subject="sms-grower-uuid",
        email="grower.sms@example.test",
        display_name="SMS Grower",
        role="operator",
        registration_provider="email",
        phone_e164="+639171234567",
        phone_verified_at=datetime.now(UTC),
        onboarding_email_verified_at=None,
        is_active=True,
    )
    isolated_db.add_all([google_user, sms_grower])
    isolated_db.commit()

    def _mock_profile(uid: str, email: str, providers: list[str]):
        res = MagicMock()
        res.status_code = 200
        res.json.return_value = {
            "id": uid,
            "email": email,
            "email_confirmed_at": "2026-01-01T00:00:00Z",
            "factors": [],
            "app_metadata": {"provider": providers[0], "providers": providers},
        }
        res.raise_for_status = MagicMock()
        return res

    app.dependency_overrides[get_db] = lambda: isolated_db
    try:
        with TestClient(app) as client:
            # Google-only user -> has_password=False
            with patch(
                "httpx.AsyncClient.get",
                new_callable=AsyncMock,
                return_value=_mock_profile("google-only-uuid", google_user.email, ["google"]),
            ):
                res = client.get(
                    "/api/v1/auth/me",
                    headers={"Authorization": f"Bearer {_make_jwt('google-only-uuid')}"},
                )
                assert res.status_code == 200
                body = res.json()
                assert body["has_password"] is False
                assert body["providers"] == ["google"]
                assert body["email_verified"] is True
                assert body["phone_verified"] is False

            # SMS-only grower -> phone_verified=True, email_verified=False, has_password=True
            with patch(
                "httpx.AsyncClient.get",
                new_callable=AsyncMock,
                return_value=_mock_profile("sms-grower-uuid", sms_grower.email, ["email"]),
            ):
                res = client.get(
                    "/api/v1/auth/me",
                    headers={"Authorization": f"Bearer {_make_jwt('sms-grower-uuid')}"},
                )
                assert res.status_code == 200
                body = res.json()
                assert body["has_password"] is True
                assert body["phone_verified"] is True
                assert body["phone_e164"] == "+639171234567"
                assert body["email_verified"] is False
    finally:
        app.dependency_overrides.clear()


def test_admin_invite_and_isolated_admin_operations_write_admin_fks(isolated_db, monkeypatch):
    monkeypatch.setattr(settings, "supabase_url", "https://example.supabase.co")
    monkeypatch.setattr(settings, "supabase_service_role_key", "service-role-secret")
    monkeypatch.setattr(settings, "admin_frontend_url", "http://localhost:5174")

    admin = Admin(
        auth_user_id="admin-aal2-uuid",
        email="lead@sproutsync.test",
        display_name="Lead Admin",
        first_name="Lead",
        last_name="Admin",
        admin_level="superadmin",
        is_active=True,
        mfa_enrolled_at=datetime.now(UTC),
    )
    operator = User(
        google_subject="op-uuid",
        email="grower@example.test",
        display_name="Farm Grower",
        role="operator",
        is_active=True,
    )
    isolated_db.add_all([admin, operator])
    isolated_db.commit()

    listing = StoreListing(
        owner_id=operator.id,
        store_name="Green Sprouts",
        city="Caloocan",
        pickup="Main Market",
        price_per_kg=120.0,
        min_order_kg=1.0,
        availability="available",
        contact_phone="09171234567",
        published=True,
    )
    alert = Alert(
        owner_id=operator.id,
        title="Low fresh tank",
        message="Fresh tank below 20%",
        severity="warning",
        status="open",
    )
    isolated_db.add_all([listing, alert])
    isolated_db.commit()

    app.dependency_overrides[get_db] = lambda: isolated_db
    try:
        with TestClient(app) as client:
            # Non-admin operator is blocked from /api/v1/admin/invite and /api/v1/admin/admins
            app.dependency_overrides[get_current_user] = lambda: operator
            assert client.get("/api/v1/admin/admins").status_code == 403
            assert (
                client.post(
                    "/api/v1/admin/invite",
                    json={"email": "newadmin@sproutsync.test", "first_name": "New"},
                ).status_code
                == 403
            )

            # Switch to isolated Admin record from public.admins
            app.dependency_overrides[get_current_user] = lambda: admin
            app.dependency_overrides[get_current_admin] = lambda: admin

            # 1. Invite new admin -> inserts into public.admins + ActivityLog(actor_admin_id)
            invite_response = MagicMock()
            invite_response.status_code = 200
            invite_response.content = b'{"id":"invited-admin-uuid"}'
            invite_response.json.return_value = {"id": "invited-admin-uuid", "email": "ops@sproutsync.test"}
            invite_response.raise_for_status = MagicMock()

            with patch("httpx.AsyncClient.post", new_callable=AsyncMock, return_value=invite_response) as mock_post:
                res = client.post(
                    "/api/v1/admin/invite",
                    json={
                        "email": "ops@sproutsync.test",
                        "first_name": "Ops",
                        "last_name": "Admin",
                        "admin_level": "admin",
                    },
                )
                assert res.status_code == 201
                body = res.json()
                assert body["email"] == "ops@sproutsync.test"
                assert body["invited_by"] == admin.id
                assert mock_post.await_args.kwargs["json"]["redirect_to"] == "http://localhost:5174/accept-invite"

            # Duplicate admin invite returns 409
            dup = client.post(
                "/api/v1/admin/invite",
                json={"email": "ops@sproutsync.test", "first_name": "Ops"},
            )
            assert dup.status_code == 409

            # Admin roster lists only public.admins rows
            roster = client.get("/api/v1/admin/admins")
            assert roster.status_code == 200
            assert {row["email"] for row in roster.json()} == {"lead@sproutsync.test", "ops@sproutsync.test"}

            # 2. Grant serial writes granted_by_admin_id & actor_admin_id (never touches users FK)
            grant = client.post(
                "/api/v1/superadmin/device-grants",
                json={"operator_id": operator.id, "serial_number": "ESP32-SS-2026-001", "name": "Chamber 1"},
            )
            assert grant.status_code == 201
            device = isolated_db.scalar(select(Device).where(Device.serial_number == "ESP32-SS-2026-001"))
            assert device is not None
            assert device.granted_by is None
            assert device.granted_by_admin_id == admin.id

            # 3. Moderate store writes StoreModeration.actor_admin_id & ActivityLog.actor_admin_id
            mod = client.patch(
                f"/api/v1/admin/stores/{listing.id}/moderation",
                json={"moderation": "hidden", "reason": "Pending investigation of buyer quality report."},
            )
            assert mod.status_code == 200
            mod_row = isolated_db.scalar(select(StoreModeration).where(StoreModeration.store_id == listing.id))
            assert mod_row is not None
            assert mod_row.actor_id is None
            assert mod_row.actor_admin_id == admin.id

            # 4. Admin cannot promote a public.users account into admin via workflow setUserRole
            promote = client.post(
                "/api/v1/workflow/actions/setUserRole",
                json={"args": [str(operator.id), "admin"]},
            )
            assert promote.status_code == 422

            # 5. Admin saves growing profile draft -> owner_admin_id set cleanly
            draft = client.post(
                "/api/v1/workflow/actions/saveProfileDraft",
                json={
                    "args": [
                        "",
                        {
                            "name": "Standard Mung Bean v2",
                            "growDays": 4,
                            "turnaroundDays": 1,
                            "rinseEveryH": 4,
                            "rinseSecondsPerTray": 45,
                            "ranges": {
                                "airTemp": [22, 28],
                                "humidity": [75, 90],
                                "waterTemp": [20, 26],
                                "light": [0, 50],
                            },
                            "lowFreshPct": 25,
                            "highWastePct": 80,
                            "note": "Verified standard growing range for local trials.",
                        },
                    ]
                },
            )
            assert draft.status_code == 200
            profile_wf = isolated_db.scalar(select(WorkflowRecord).where(WorkflowRecord.kind == "profile"))
            assert profile_wf is not None
            assert profile_wf.owner_id is None
            assert profile_wf.owner_admin_id == admin.id

            # 6. Admin notices & alert receipts use recipient_admin_id / AdminAlertReceipt
            notice = WorkspaceNotice(
                recipient_admin_id=admin.id,
                kind="report",
                title="Buyer report",
                body="Needs review",
                page="moderation",
            )
            isolated_db.add(notice)
            isolated_db.commit()

            state_before = client.get("/api/v1/workflow/state").json()
            assert any(n["id"] == notice.id for n in state_before["notices"])

            mark = client.post(
                "/api/v1/workflow/actions/markNotices",
                json={"args": [[notice.id, f"alert:{alert.id}"]]},
            )
            assert mark.status_code == 200
            assert isolated_db.get(AdminAlertReceipt, (admin.id, alert.id)) is not None

            # Verify audit logs recorded actor_admin_id
            admin_logs = isolated_db.scalars(
                select(ActivityLog).where(ActivityLog.actor_admin_id == admin.id)
            ).all()
            assert any(log.action == "admin_invited" and log.owner_id is None for log in admin_logs)
    finally:
        app.dependency_overrides.clear()


def test_strict_cors_origins_forbid_wildcards_and_restrict_localhost_to_dev():
    prod = IsolatedSettings(
        app_env="production",
        allowed_origins="https://sprout-sync-nu.vercel.app, https://sprout-sync-admin.vercel.app/",
        frontend_url="",
        admin_frontend_url="",
    )
    assert prod.cors_allowed_origins() == [
        "https://sprout-sync-nu.vercel.app",
        "https://sprout-sync-admin.vercel.app",
    ]
    assert "http://localhost:5173" not in prod.cors_allowed_origins()
    assert "*" not in prod.cors_allowed_origins()

    dev = IsolatedSettings(
        app_env="development",
        allowed_origins="",
        frontend_url="http://localhost:5173",
        admin_frontend_url="http://localhost:5174",
    )
    origins = dev.cors_allowed_origins()
    assert "http://localhost:5173" in origins
    assert "http://localhost:5174" in origins
    assert "http://127.0.0.1:5173" in origins
    assert "http://127.0.0.1:5174" in origins

    # Verify the FastAPI app middleware no longer registers wildcard allow_origin_regex.
    cors_mw = next((m for m in app.user_middleware if m.cls.__name__ == "CORSMiddleware"), None)
    assert cors_mw is not None
    assert not cors_mw.kwargs.get("allow_origin_regex")


def test_phase_1_migrations_compile_security_sms_and_admins_table(monkeypatch):
    monkeypatch.setattr(
        settings,
        "database_url",
        "postgresql+psycopg://postgres:unused@localhost/postgres",
    )
    output = StringIO()
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"), output_buffer=output)
    command.upgrade(config, "head", sql=True)
    sql = output.getvalue()
    assert "0030_security_advisor_fixes" in sql
    assert "sync_evaluator_access_identity" in sql
    assert "0031_phone_sms_verification" in sql
    assert "phone_e164" in sql
    assert "0032_separate_admins_table" in sql
    assert "create table if not exists public.admins" in sql
    assert "users_non_admin_role_check" in sql
    assert "public.ensure_admin_profile()" in sql
    assert "public.current_admin_id()" in sql


def test_admin_roster_update_enforces_superadmin_and_last_superadmin_guards(isolated_db):
    lead = Admin(
        auth_user_id="lead-superadmin-uuid",
        email="lead@sproutsync.test",
        display_name="Lead Superadmin",
        first_name="Lead",
        last_name="Superadmin",
        admin_level="superadmin",
        is_active=True,
        mfa_enrolled_at=datetime.now(UTC),
    )
    ops = Admin(
        auth_user_id="ops-admin-uuid",
        email="ops@sproutsync.test",
        display_name="Ops Admin",
        first_name="Ops",
        last_name="Admin",
        admin_level="admin",
        is_active=True,
        mfa_enrolled_at=datetime.now(UTC),
    )
    isolated_db.add_all([lead, ops])
    isolated_db.commit()

    app.dependency_overrides[get_db] = lambda: isolated_db
    try:
        with TestClient(app) as client:
            # Regular admin cannot modify admin roster (403)
            app.dependency_overrides[get_current_user] = lambda: ops
            app.dependency_overrides[get_current_admin] = lambda: ops
            assert (
                client.patch(
                    f"/api/v1/admin/admins/{lead.id}",
                    json={"is_active": False},
                ).status_code
                == 403
            )

            # Switch to superadmin
            app.dependency_overrides[get_current_user] = lambda: lead
            app.dependency_overrides[get_current_admin] = lambda: lead

            # Cannot deactivate or demote self (409)
            assert (
                client.patch(
                    f"/api/v1/admin/admins/{lead.id}",
                    json={"is_active": False},
                ).status_code
                == 409
            )
            assert (
                client.patch(
                    f"/api/v1/admin/admins/{lead.id}",
                    json={"admin_level": "admin"},
                ).status_code
                == 409
            )

            # Can update details, promote to superadmin, deactivate, and reactivate another admin
            promoted = client.patch(
                f"/api/v1/admin/admins/{ops.id}",
                json={
                    "first_name": "Operations",
                    "last_name": "Lead",
                    "organization": "SproutSync Ops",
                    "admin_level": "superadmin",
                },
            )
            assert promoted.status_code == 200
            body = promoted.json()
            assert body["display_name"] == "Operations Lead"
            assert body["organization"] == "SproutSync Ops"
            assert body["admin_level"] == "superadmin"

            deactivated = client.patch(
                f"/api/v1/admin/admins/{ops.id}",
                json={"is_active": False},
            )
            assert deactivated.status_code == 200
            assert deactivated.json()["is_active"] is False

            reactivated = client.patch(
                f"/api/v1/admin/admins/{ops.id}",
                json={"is_active": True},
            )
            assert reactivated.status_code == 200
            assert reactivated.json()["is_active"] is True
    finally:
        app.dependency_overrides.clear()
