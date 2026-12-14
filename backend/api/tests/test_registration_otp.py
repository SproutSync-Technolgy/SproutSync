"""Phase 2 verification: role-specific OTP registration (Grower = TextBee SMS, Evaluator = Email OTP)."""

from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.config import settings
from app.db import Base, get_db
from app.main import app
from app.models import Admin, Device, User, WorkflowRecord, WorkspaceNotice
from app.sms import mask_email, mask_phone, normalize_ph_phone, send_sms_otp


@pytest.fixture
def reg_client(monkeypatch):
    monkeypatch.setattr(settings, "supabase_url", "https://example.supabase.co")
    monkeypatch.setattr(settings, "supabase_anon_key", "anon-key")
    monkeypatch.setattr(settings, "supabase_service_role_key", "service-role-key")
    monkeypatch.setattr(settings, "sms_provider", "textbee")
    monkeypatch.setattr(settings, "textbee_api_key", "textbee-test-key")
    monkeypatch.setattr(settings, "textbee_device_id", "")
    monkeypatch.setattr(settings, "google_smtp_email", "noreply@sproutsync.test")
    monkeypatch.setattr(settings, "google_app_password", "abcd efgh ijkl mnop")

    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        admin = Admin(
            auth_user_id="admin-reg-uuid",
            email="admin@sproutsync.test",
            display_name="Primary Admin",
            admin_level="superadmin",
            is_active=True,
        )
        db.add(admin)
        db.commit()
        app.dependency_overrides[get_db] = lambda: db
        with TestClient(app) as client:
            yield client, db, admin
        app.dependency_overrides.clear()
    engine.dispose()


def test_ph_phone_normalization_and_masking():
    assert normalize_ph_phone("0917 123 4567") == "+639171234567"
    assert normalize_ph_phone("0917-123-4567") == "+639171234567"
    assert normalize_ph_phone("9171234567") == "+639171234567"
    assert normalize_ph_phone("639171234567") == "+639171234567"
    assert normalize_ph_phone("+639171234567") == "+639171234567"
    assert mask_phone("+639171234567") == "+63917••••567"
    assert mask_email("evaluator@ucc.edu.ph") == "ev•••••••@ucc.edu.ph"

    for invalid in ("12345", "+14155550100", "08171234567", ""):
        with pytest.raises(ValueError):
            normalize_ph_phone(invalid)


@pytest.mark.anyio
async def test_sms_provider_textbee_and_disabled(monkeypatch):
    monkeypatch.setattr(settings, "sms_provider", "disabled")
    from fastapi import HTTPException

    with pytest.raises(HTTPException) as err:
        await send_sms_otp("+639171234567", "123456")
    assert err.value.status_code == 503

    monkeypatch.setattr(settings, "sms_provider", "textbee")
    monkeypatch.setattr(settings, "textbee_api_key", "tb-key")
    monkeypatch.setattr(settings, "textbee_device_id", "dev-99")
    ok_res = MagicMock(is_success=True, status_code=200)
    with patch("httpx.AsyncClient.post", new_callable=AsyncMock, return_value=ok_res) as mock_post:
        await send_sms_otp("+639171234567", "654321")
        assert mock_post.await_args.args[0] == "https://api.textbee.dev/api/v1/gateway/devices/dev-99/send-sms"
        assert mock_post.await_args.kwargs["headers"]["x-api-key"] == "tb-key"
        assert mock_post.await_args.kwargs["json"]["recipients"] == ["+639171234567"]


def test_grower_registration_uses_textbee_sms_only_and_confirms_supabase(reg_client):
    client, db, admin = reg_client
    captured_sms: list[tuple[str, str]] = []

    async def fake_sms(phone_e164: str, code: str) -> None:
        captured_sms.append((phone_e164, code))

    with (
        patch("app.registration.create_supabase_unconfirmed_user", new_callable=AsyncMock, return_value="grower-uid-1"),
        patch("app.registration.confirm_supabase_user", new_callable=AsyncMock) as mock_confirm,
        patch("app.registration.send_sms_otp", side_effect=fake_sms),
        patch("app.registration._send_email_otp_sync") as mock_smtp,
    ):
        # Invalid controller serial is rejected before touching Supabase
        bad = client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Juan Dela Cruz",
                "email": "juan@farm.ph",
                "password": "StrongPassword1",
                "phone": "0917 111 2222",
                "organization": "Caloocan Sprouts",
                "city": "Caloocan",
                "requested_role": "operator",
                "role_proof": "BAD-SERIAL",
            },
        )
        assert bad.status_code == 422

        # Valid Grower registration -> sends TextBee SMS ONLY, NEVER SMTP!
        res = client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Juan Dela Cruz",
                "email": "juan@farm.ph",
                "password": "StrongPassword1",
                "phone": "0917 111 2222",
                "organization": "Caloocan Sprouts",
                "city": "Caloocan",
                "requested_role": "operator",
                "role_proof": "esp32-ss-2026-042",
            },
        )
        assert res.status_code == 201
        body = res.json()
        assert body["verification_channel"] == "sms"
        assert body["otp_sent"] is True
        assert body["phone_e164"] == "+639171112222"
        assert mock_smtp.call_count == 0
        assert len(captured_sms) == 1

        token = body["registration_token"]

        # Resend within 60s returns cooldown_active
        cool = client.post("/api/v1/auth/verify/sms/send", json={"registration_token": token})
        assert cool.status_code == 200
        assert cool.json()["status"] == "cooldown_active"

        # Editing mobile number resets cooldown & dispatches to new number
        edited = client.post(
            "/api/v1/auth/verify/sms/send",
            json={"registration_token": token, "phone": "0918 555 6666"},
        )
        assert edited.status_code == 200
        assert edited.json()["status"] == "sent"
        assert edited.json()["phone_e164"] == "+639185556666"
        assert len(captured_sms) == 2
        latest_code = captured_sms[-1][1]

        # Wrong code decrements attempts cleanly
        wrong = client.post(
            "/api/v1/auth/verify/sms/confirm",
            json={"registration_token": token, "code": "000000"},
        )
        assert wrong.status_code == 400
        assert "4 attempts remaining" in wrong.json()["detail"]

        # Valid code confirms phone_verified_at (NOT email_verified) & confirms Supabase Auth
        ok = client.post(
            "/api/v1/auth/verify/sms/confirm",
            json={"registration_token": token, "code": latest_code},
        )
        assert ok.status_code == 200
        assert ok.json()["status"] == "verified"
        assert ok.json()["can_sign_in"] is True
        assert ok.json()["phone_verified"] is True
        assert ok.json()["email_verified"] is False
        mock_confirm.assert_awaited_once_with(
            "grower-uid-1",
            email_confirm=True,
            phone_e164="+639185556666",
            phone_confirm=True,
        )

    user = db.scalar(select(User).where(User.email == "juan@farm.ph"))
    assert user is not None
    assert user.phone_verified_at is not None
    assert user.onboarding_email_verified_at is None
    assert user.role == "pending"

    app_record = db.scalar(select(WorkflowRecord).where(WorkflowRecord.owner_id == user.id, WorkflowRecord.kind == "application"))
    assert app_record is not None
    assert app_record.payload["proof"] == "ESP32-SS-2026-042"
    assert db.scalar(select(WorkspaceNotice).where(WorkspaceNotice.recipient_admin_id == admin.id)) is not None


def test_evaluator_registration_uses_email_otp_only_and_enforces_lockout(reg_client):
    client, db, _admin = reg_client
    captured_emails: list[tuple[str, str]] = []

    def fake_email(to_email: str, code: str) -> None:
        captured_emails.append((to_email, code))

    with (
        patch("app.registration.create_supabase_unconfirmed_user", new_callable=AsyncMock, return_value="eval-uid-1"),
        patch("app.registration.confirm_supabase_user", new_callable=AsyncMock) as mock_confirm,
        patch("app.registration._send_email_otp_sync", side_effect=fake_email),
        patch("app.registration.send_sms_otp", new_callable=AsyncMock) as mock_sms,
    ):
        res = client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Prof Maria Santos",
                "email": "maria.santos@ucc.edu.ph",
                "password": "StrongPassword1",
                "phone": "0917 333 4444",
                "organization": "University of Caloocan City",
                "city": "Caloocan",
                "requested_role": "evaluator",
                "role_proof": "UCC-FAC-2026-09",
            },
        )
        assert res.status_code == 201
        body = res.json()
        assert body["verification_channel"] == "email"
        assert body["otp_sent"] is True
        assert mock_sms.await_count == 0
        assert len(captured_emails) == 1
        token = body["registration_token"]
        code = captured_emails[0][1]

        # Tampered token rejected with 401
        tampered = client.post(
            "/api/v1/auth/verify/email/confirm",
            json={"registration_token": token + "tampered", "code": code},
        )
        assert tampered.status_code == 401

        # 5 wrong attempts trigger 429 lockout
        wrong_code = "000000" if code != "000000" else "999999"
        for i in range(4):
            attempt = client.post(
                "/api/v1/auth/verify/email/confirm",
                json={"registration_token": token, "code": wrong_code},
            )
            assert attempt.status_code == 400
        locked = client.post(
            "/api/v1/auth/verify/email/confirm",
            json={"registration_token": token, "code": wrong_code},
        )
        assert locked.status_code == 429

        # Unlock via DB timestamp to test successful confirmation
        user = db.scalar(select(User).where(User.email == "maria.santos@ucc.edu.ph"))
        assert user is not None
        user.verification_locked_until = None
        user.verification_attempts = 0
        db.commit()

        confirmed = client.post(
            "/api/v1/auth/verify/email/confirm",
            json={"registration_token": token, "code": code},
        )
        assert confirmed.status_code == 200
        assert confirmed.json()["email_verified"] is True
        assert confirmed.json()["phone_verified"] is False
        mock_confirm.assert_awaited_once_with("eval-uid-1", email_confirm=True)


def test_duplicate_controller_serial_is_blocked_at_registration(reg_client):
    client, db, _admin = reg_client
    owner = User(
        google_subject="existing-grower",
        email="existing@farm.ph",
        display_name="Existing Grower",
        role="operator",
        is_active=True,
    )
    db.add(owner)
    db.flush()
    db.add(Device(owner_id=owner.id, name="Chamber A", serial_number="ESP32-SS-2026-777"))
    db.commit()

    res = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Another Grower",
            "email": "another@farm.ph",
            "password": "StrongPassword1",
            "phone": "0917 888 9999",
            "organization": "North Farm",
            "city": "Caloocan",
            "requested_role": "operator",
            "role_proof": "ESP32-SS-2026-777",
        },
    )
    assert res.status_code == 409
    assert "already assigned" in res.json()["detail"]


def test_failed_otp_delivery_rolls_back_account_completely(reg_client):
    from fastapi import HTTPException

    client, db, admin = reg_client
    with (
        patch("app.registration.create_supabase_unconfirmed_user", new_callable=AsyncMock, return_value="rollback-uid-1"),
        patch("app.registration.delete_supabase_user", new_callable=AsyncMock) as mock_delete,
        patch(
            "app.registration.send_sms_otp",
            new_callable=AsyncMock,
            side_effect=HTTPException(status_code=503, detail="SMS gateway offline"),
        ),
    ):
        res = client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Rollback Grower",
                "email": "rollback@farm.ph",
                "password": "StrongPassword1",
                "phone": "0917 444 5555",
                "organization": "Test Farm",
                "city": "Caloocan",
                "requested_role": "operator",
                "role_proof": "ESP32-SS-2026-501",
            },
        )
        assert res.status_code == 503
        assert "SMS gateway offline" in res.json()["detail"]
        mock_delete.assert_awaited_once_with("rollback-uid-1")

    assert db.scalar(select(User).where(User.email == "rollback@farm.ph")) is None
    assert db.scalar(select(WorkflowRecord).where(WorkflowRecord.kind == "application")) is None
    assert db.scalar(select(WorkspaceNotice).where(WorkspaceNotice.recipient_admin_id == admin.id)) is None


def test_abandoned_unverified_registration_can_be_retried_cleanly(reg_client):
    client, db, _admin = reg_client
    stale = User(
        google_subject="stale-uid-1",
        email="group5.bscs3b@gmail.com",
        display_name="Stale Attempt",
        role="pending",
        is_active=True,
        profile_complete=True,
        registration_provider="email",
        phone_verified_at=None,
        onboarding_email_verified_at=None,
    )
    db.add(stale)
    db.flush()
    db.add(WorkflowRecord(kind="application", owner_id=stale.id, status="pending", payload={"role": "operator"}))
    db.commit()

    with (
        patch("app.registration.delete_supabase_user", new_callable=AsyncMock) as mock_delete,
        patch("app.registration.create_supabase_unconfirmed_user", new_callable=AsyncMock, return_value="fresh-uid-2"),
        patch("app.registration.send_sms_otp", new_callable=AsyncMock),
    ):
        res = client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Group 5 Grower",
                "email": "group5.bscs3b@gmail.com",
                "password": "StrongPassword1",
                "phone": "0917 666 7777",
                "organization": "UCC Farm",
                "city": "Caloocan",
                "requested_role": "operator",
                "role_proof": "ESP32-SS-2026-502",
            },
        )
        assert res.status_code == 201
        mock_delete.assert_awaited_once_with("stale-uid-1")

    refreshed = db.scalar(select(User).where(User.email == "group5.bscs3b@gmail.com"))
    assert refreshed is not None
    assert refreshed.google_subject == "fresh-uid-2"

