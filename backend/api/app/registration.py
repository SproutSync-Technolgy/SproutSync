"""Role-specific staff registration and OTP verification.

- Grower (operator): Email/Password -> Details & PH Mobile -> TextBee SMS OTP (NO Email OTP).
- Quality Checker (evaluator): Email/Password -> Details & Credential ID -> Gmail SMTP Email OTP (NO SMS OTP).
"""

import base64
import hashlib
import hmac
import json
import logging
import re
import secrets
import smtplib
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from typing import Annotated, Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.auth import bearer_scheme, get_current_user, supabase_admin_headers
from app.config import settings
from app.db import get_db
from app.models import Admin, Device, ReportAttempt, User, WorkflowRecord
from app.sms import mask_email, mask_phone, normalize_ph_phone, send_sms_otp
from app.workflows import administrators, notify

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/auth", tags=["auth"])

_EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")
_ESP32_RE = re.compile(r"^ESP32-SS-\d{4}-\d{3}$", re.IGNORECASE)
OTP_TTL_SECONDS = 600
OTP_COOLDOWN_SECONDS = 60
OTP_MAX_ATTEMPTS = 5
OTP_LOCKOUT_SECONDS = 900
REGISTRATION_TOKEN_TTL_SECONDS = 1800


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


def _token_secret() -> bytes:
    seed = settings.supabase_service_role_key or settings.database_url or "sproutsync-local-registration"
    return hashlib.sha256(f"sproutsync-reg-token:{seed}".encode("utf-8")).digest()


def make_registration_token(user_id: int, auth_uid: str, role: str) -> str:
    payload = {
        "uid": auth_uid,
        "user_id": user_id,
        "role": role,
        "exp": int(_now_utc().timestamp()) + REGISTRATION_TOKEN_TTL_SECONDS,
    }
    raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    encoded = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    sig = hmac.new(_token_secret(), encoded.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{encoded}.{sig}"


def parse_registration_token(token: str) -> dict:
    try:
        encoded, sig = token.strip().split(".", 1)
    except ValueError as err:
        raise HTTPException(status_code=401, detail="Registration session is invalid. Please register or sign in again.") from err
    expected = hmac.new(_token_secret(), encoded.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected):
        raise HTTPException(status_code=401, detail="Registration session is invalid. Please register or sign in again.")
    try:
        padded = encoded + "=" * (-len(encoded) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded))
    except (ValueError, TypeError) as err:
        raise HTTPException(status_code=401, detail="Registration session is invalid.") from err
    if not isinstance(payload, dict) or int(payload.get("exp", 0)) < int(_now_utc().timestamp()):
        raise HTTPException(status_code=401, detail="Registration session expired. Sign in or request a new verification code.")
    return payload


def _otp_hash(channel: str, user_id: int, code: str) -> str:
    return hashlib.sha256(f"{channel}:{user_id}:{code.strip()}".encode("utf-8")).hexdigest()


def _rate_limit_ip(db: Session, request: Request, bucket: str, limit: int, window_minutes: int = 15) -> None:
    host = request.client.host if request.client else "unknown"
    sender = f"{bucket}:{hashlib.sha256(host.encode('utf-8')).hexdigest()[:48]}"
    cutoff = _now_utc() - timedelta(minutes=window_minutes)
    db.execute(delete(ReportAttempt).where(ReportAttempt.sender == sender, ReportAttempt.created_at <= cutoff))
    count = db.scalar(select(func.count()).select_from(ReportAttempt).where(ReportAttempt.sender == sender)) or 0
    if count >= limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many verification requests from this network. Please wait a few minutes before trying again.",
            headers={"Retry-After": str(window_minutes * 60)},
        )
    db.add(ReportAttempt(sender=sender, created_at=_now_utc()))


def _send_email_otp_sync(to_email: str, code: str) -> None:
    smtp_email = settings.google_smtp_email.strip()
    smtp_password = settings.clean_google_app_password
    if not smtp_email or not smtp_password:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Verification email delivery is not configured. Set GOOGLE_SMTP_EMAIL and GOOGLE_APP_PASSWORD on the server.",
        )

    msg = EmailMessage()
    msg["Subject"] = "SproutSync - Your Evaluator Verification Code"
    msg["From"] = f"SproutSync <{smtp_email}>"
    msg["To"] = to_email
    msg.set_content(
        f"Welcome to SproutSync!\n\nYour 6-digit evaluator verification code is: {code}\n\n"
        "This code will expire in 10 minutes.\n"
        "If you did not request this code, you can safely ignore this email."
    )
    msg.add_alternative(
        f"""\
<!DOCTYPE html>
<html>
  <body style="font-family: sans-serif; color: #111; line-height: 1.5; padding: 20px;">
    <h2>Welcome to SproutSync</h2>
    <p>Enter this 6-digit verification code to confirm your evaluator email address:</p>
    <div style="font-size: 28px; font-weight: bold; letter-spacing: 4px; color: #047857; padding: 12px 0;">
      {code}
    </div>
    <p style="font-size: 14px; color: #666;">This code expires in 10 minutes. Do not share it with anyone.</p>
  </body>
</html>
""",
        subtype="html",
    )

    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as server:
            server.starttls()
            server.login(smtp_email, smtp_password)
            server.send_message(msg)
    except (smtplib.SMTPException, OSError) as err:
        logger.warning("Evaluator email OTP delivery failed (%s)", type(err).__name__)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Failed to send verification email. Check server SMTP settings and try again.",
        ) from err


async def create_supabase_unconfirmed_user(
    email: str,
    password: str,
    phone_e164: str,
    user_metadata: dict[str, str],
) -> str:
    """Create a Supabase Auth identity via the server-only Admin API (unconfirmed until OTP)."""
    if not settings.supabase_url or not settings.supabase_service_role_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Registration service is not configured. Set SUPABASE_SERVICE_ROLE_KEY on the server.",
        )
    try:
        async with httpx.AsyncClient(timeout=12) as client:
            response = await client.post(
                f"{settings.supabase_url.rstrip('/')}/auth/v1/admin/users",
                headers=supabase_admin_headers(content_type=True),
                json={
                    "email": email,
                    "password": password,
                    "phone": phone_e164,
                    "email_confirm": False,
                    "phone_confirm": False,
                    "user_metadata": user_metadata,
                },
            )
        if response.status_code in (400, 422):
            body = response.json() if response.content else {}
            msg = str(body.get("msg") or body.get("message") or "")
            if "already" in msg.lower() or "exists" in msg.lower() or "registered" in msg.lower():
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="An account with this email already exists. Sign in or use 'Forgot or set password'.",
                )
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=msg or "Could not create account with the provided credentials.",
            )
        response.raise_for_status()
        uid = response.json().get("id")
        if not uid:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Supabase Auth did not return a user ID during registration.",
            )
        return str(uid)
    except HTTPException:
        raise
    except httpx.HTTPError as err:
        logger.warning("Supabase Admin create-user failed (%s)", type(err).__name__)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to reach authentication service. Please try again shortly.",
        ) from err


async def delete_supabase_user(auth_uid: str) -> None:
    """Best-effort rollback: delete an unconfirmed Supabase Auth user if registration fails."""
    if not auth_uid or not settings.supabase_url or not settings.supabase_service_role_key:
        return
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            res = await client.delete(
                f"{settings.supabase_url.rstrip('/')}/auth/v1/admin/users/{auth_uid}",
                headers=supabase_admin_headers(content_type=False),
            )
            if not res.is_success and res.status_code != 404:
                logger.warning("Supabase Admin rollback delete returned status %s", res.status_code)
    except httpx.HTTPError as err:
        logger.warning("Supabase Admin rollback delete failed (%s)", type(err).__name__)


def _assert_delivery_configured(requested_role: Literal["operator", "evaluator"]) -> None:
    """Fail fast before creating any Auth/DB record if the role's OTP channel is not configured."""
    if requested_role == "operator":
        provider = settings.sms_provider.strip().lower()
        if provider == "textbee" and settings.textbee_api_key.strip():
            return
        if provider == "iprogsms" and settings.iprogsms_api_token.strip():
            return
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="SMS verification delivery is not configured on this server. Set SMS_PROVIDER=textbee and TEXTBEE_API_KEY.",
        )
    if not settings.google_smtp_email.strip() or not settings.clean_google_app_password:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Verification email delivery is not configured. Set GOOGLE_SMTP_EMAIL and GOOGLE_APP_PASSWORD on the server.",
        )


async def confirm_supabase_user(
    auth_uid: str,
    *,
    email_confirm: bool = True,
    phone_e164: str | None = None,
    phone_confirm: bool = False,
) -> None:
    """Confirm the user in Supabase Auth after SproutSync OTP verification succeeds."""
    if not settings.supabase_url or not settings.supabase_service_role_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase service-role key is not configured on the server.",
        )
    body: dict[str, object] = {"email_confirm": email_confirm}
    if phone_e164:
        body["phone"] = phone_e164
    if phone_confirm:
        body["phone_confirm"] = True
    try:
        async with httpx.AsyncClient(timeout=12) as client:
            response = await client.put(
                f"{settings.supabase_url.rstrip('/')}/auth/v1/admin/users/{auth_uid}",
                headers=supabase_admin_headers(content_type=True),
                json=body,
            )
        response.raise_for_status()
    except httpx.HTTPError as err:
        logger.warning("Supabase Admin confirm-user failed (%s)", type(err).__name__)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Verified locally, but could not finalize authentication account. Please retry.",
        ) from err


async def _resolve_otp_user(
    registration_token: str | None,
    credentials: HTTPAuthorizationCredentials | None,
    db: Session,
) -> User:
    if registration_token:
        claims = parse_registration_token(registration_token)
        user = db.scalar(
            select(User).where(
                User.id == int(claims["user_id"]),
                User.google_subject == str(claims["uid"]),
            )
        )
        if user is None or not user.is_active:
            raise HTTPException(status_code=404, detail="Registration account not found.")
        return user
    principal = await get_current_user(credentials=credentials, db=db)
    if not isinstance(principal, User):
        raise HTTPException(status_code=403, detail="Staff registration verification is not applicable to administrator accounts.")
    return principal


class RegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    full_name: str = Field(min_length=3, max_length=160)
    email: str = Field(min_length=5, max_length=320)
    password: str = Field(min_length=8, max_length=128)
    phone: str = Field(min_length=10, max_length=32)
    organization: str = Field(min_length=2, max_length=160)
    province: str = Field(default="Metro Manila (NCR)", min_length=2, max_length=120)
    city: str = Field(min_length=2, max_length=120)
    requested_role: Literal["operator", "evaluator"]
    role_proof: str = Field(min_length=4, max_length=240)

    @field_validator("email")
    @classmethod
    def valid_email(cls, value: str) -> str:
        clean = value.lower().strip()
        if not _EMAIL_RE.fullmatch(clean):
            raise ValueError("Enter a valid email address, like name@example.com.")
        return clean

    @field_validator("password")
    @classmethod
    def strong_password(cls, value: str) -> str:
        if len(value) < 8 or not any(c.isupper() for c in value) or not any(c.islower() for c in value) or not any(c.isdigit() for c in value):
            raise ValueError("Password must be at least 8 characters with uppercase, lowercase, and a number.")
        return value


class RegisterResponse(BaseModel):
    status: str
    verification_channel: Literal["sms", "email"]
    registration_token: str
    masked_target: str
    phone_e164: str | None = None
    otp_sent: bool
    message: str
    expires_in_seconds: int = OTP_TTL_SECONDS
    retry_after_seconds: int = OTP_COOLDOWN_SECONDS


class OtpSendRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    registration_token: str | None = None
    phone: str | None = Field(default=None, max_length=32)


class OtpSendResponse(BaseModel):
    status: str
    verification_channel: Literal["sms", "email"]
    masked_target: str
    phone_e164: str | None = None
    message: str
    retry_after_seconds: int | None = None
    expires_in_seconds: int | None = None


class OtpConfirmRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    registration_token: str | None = None
    code: str = Field(min_length=6, max_length=8)


class OtpConfirmResponse(BaseModel):
    status: str
    verification_channel: Literal["sms", "email"]
    message: str
    can_sign_in: bool = False
    phone_verified: bool = False
    email_verified: bool = False


@router.post(
    "/register",
    response_model=RegisterResponse,
    status_code=status.HTTP_201_CREATED,
    responses={
        409: {"description": "Email or controller serial is already registered."},
        422: {"description": "Validation failed for name, email, password, PH phone, or role proof."},
        429: {"description": "Too many registration attempts from this network."},
        503: {"description": "Supabase Admin API is unconfigured or unreachable."},
    },
)
async def register_staff_account(
    payload: RegisterRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> RegisterResponse:
    """Register a new Grower (operator) or Quality Checker (evaluator) account with role-specific OTP.

    Validates all account details, Philippine mobile number (+639) and role proof before
    creating an unconfirmed Supabase Auth user, a pending public.users record and an atomic
    pending role application. Growers receive a 6-digit TextBee SMS OTP only (no Email OTP);
    Evaluators receive a 6-digit Gmail SMTP Email OTP only (no SMS OTP).
    """
    _rate_limit_ip(db, request, "reg", limit=10, window_minutes=15)

    try:
        phone_e164 = normalize_ph_phone(payload.phone)
    except ValueError as err:
        raise HTTPException(status_code=422, detail=str(err)) from err

    proof = payload.role_proof.strip()
    if payload.requested_role == "operator":
        if not _ESP32_RE.fullmatch(proof):
            raise HTTPException(
                status_code=422,
                detail="Controller serial must match format ESP32-SS-YYYY-NNN (for example ESP32-SS-2026-042).",
            )
        proof = proof.upper()
        if db.scalar(select(Device.id).where(func.upper(Device.serial_number) == proof)) is not None:
            raise HTTPException(
                status_code=409,
                detail="This controller serial is already assigned to an existing grower.",
            )
    else:
        if len(proof) < 6:
            raise HTTPException(
                status_code=422,
                detail="Enter your full accreditation or faculty ID (at least 6 characters).",
            )

    clean_email = payload.email.lower().strip()
    if db.scalar(select(Admin.id).where(func.lower(Admin.email) == clean_email)) is not None:
        raise HTTPException(
            status_code=409,
            detail="An account with this email already exists. Sign in or use 'Forgot or set password'.",
        )

    existing_user = db.scalar(select(User).where(func.lower(User.email) == clean_email))
    if existing_user is not None:
        is_abandoned_unverified = (
            existing_user.role == "pending"
            and existing_user.registration_provider == "email"
            and existing_user.phone_verified_at is None
            and existing_user.onboarding_email_verified_at is None
        )
        if not is_abandoned_unverified:
            raise HTTPException(
                status_code=409,
                detail="An account with this email already exists. Sign in or use 'Forgot or set password'.",
            )

    # Check OTP delivery configuration BEFORE touching Supabase Auth or Postgres.
    _assert_delivery_configured(payload.requested_role)

    # Clean up a previous abandoned unverified registration so the user is never trapped in limbo.
    if existing_user is not None:
        old_uid = existing_user.google_subject
        db.execute(
            delete(WorkflowRecord).where(
                WorkflowRecord.owner_id == existing_user.id,
                WorkflowRecord.kind == "application",
            )
        )
        db.delete(existing_user)
        db.commit()
        if old_uid:
            await delete_supabase_user(old_uid)

    parts = payload.full_name.strip().split(" ", 1)
    first_name = parts[0][:80]
    last_name = (parts[1] if len(parts) > 1 else "")[:80]

    auth_uid = await create_supabase_unconfirmed_user(
        email=clean_email,
        password=payload.password,
        phone_e164=phone_e164,
        user_metadata={
            "full_name": payload.full_name.strip(),
            "requested_role": payload.requested_role,
            "organization": payload.organization.strip(),
            "province": payload.province.strip(),
            "city": payload.city.strip(),
            "role_proof": proof,
            "phone": phone_e164,
        },
    )

    try:
        user = User(
            google_subject=auth_uid,
            email=clean_email,
            display_name=payload.full_name.strip()[:200],
            first_name=first_name,
            last_name=last_name,
            organization=payload.organization.strip()[:160],
            phone=phone_e164,
            phone_e164=phone_e164,
            role="pending",
            is_active=True,
            profile_complete=True,
            registration_provider="email",
            onboarding_email_verified_at=None,
            phone_verified_at=None,
        )
        db.add(user)
        db.flush()

        db.add(
            WorkflowRecord(
                kind="application",
                owner_id=user.id,
                status="pending",
                payload={
                    "role": payload.requested_role,
                    "proof": proof,
                    "org": payload.organization.strip(),
                    "province": payload.province.strip(),
                    "city": payload.city.strip(),
                },
            )
        )
        notify(
            db,
            administrators(db),
            "account",
            "Review requested",
            f"New {payload.requested_role} registration awaiting review.",
            "verification" if payload.requested_role == "operator" else "accreditation",
        )

        now = _now_utc()
        code = f"{secrets.randbelow(900000) + 100000}"

        if payload.requested_role == "operator":
            channel: Literal["sms", "email"] = "sms"
            masked = mask_phone(phone_e164)
            user.sms_verification_code_hash = _otp_hash("sms", user.id, code)
            user.sms_verification_expires_at = now + timedelta(seconds=OTP_TTL_SECONDS)
            user.sms_verification_attempts = 0
            user.sms_verification_last_sent_at = now
            user.sms_verification_locked_until = None
            await send_sms_otp(phone_e164, code)
            message = f"We sent a 6-digit SMS code to {masked}. Enter it below to finish registration."
        else:
            channel = "email"
            masked = mask_email(clean_email)
            user.verification_code_hash = _otp_hash("email", user.id, code)
            user.verification_expires_at = now + timedelta(seconds=OTP_TTL_SECONDS)
            user.verification_attempts = 0
            user.verification_last_sent_at = now
            user.verification_locked_until = None
            _send_email_otp_sync(clean_email, code)
            message = f"We sent a 6-digit verification code to {masked}. Enter it below to finish registration."

        db.commit()
    except Exception:
        # Full atomic rollback: never leave an unverified ghost account if OTP delivery or DB insert fails.
        db.rollback()
        await delete_supabase_user(auth_uid)
        raise

    token = make_registration_token(user.id, auth_uid, payload.requested_role)
    return RegisterResponse(
        status="pending_verification",
        verification_channel=channel,
        registration_token=token,
        masked_target=masked,
        phone_e164=phone_e164 if channel == "sms" else None,
        otp_sent=True,
        message=message,
        expires_in_seconds=OTP_TTL_SECONDS,
        retry_after_seconds=OTP_COOLDOWN_SECONDS,
    )


@router.post(
    "/verify/sms/send",
    response_model=OtpSendResponse,
    responses={
        401: {"description": "Missing or expired registration token or session."},
        422: {"description": "Invalid Philippine mobile number."},
        429: {"description": "SMS verification temporarily locked or network rate-limited."},
        503: {"description": "SMS gateway is unconfigured or unreachable."},
    },
)
async def send_sms_verification_code(
    payload: OtpSendRequest,
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)] = None,
    db: Session = Depends(get_db),
) -> OtpSendResponse:
    """Send or resend a 6-digit TextBee SMS verification code for a Grower account.

    Accepts either the short-lived registration_token from /api/v1/auth/register or an
    authenticated Supabase bearer session. Allows updating the Philippine mobile number
    before confirmation, enforces a 60-second resend cooldown and 15-minute lockout,
    and dispatches through the configured pluggable SmsProvider (TextBee).
    """
    _rate_limit_ip(db, request, "sms", limit=12, window_minutes=15)
    user = await _resolve_otp_user(payload.registration_token, credentials, db)

    if user.phone_verified_at is not None:
        masked = mask_phone(user.phone_e164 or user.phone)
        return OtpSendResponse(
            status="already_verified",
            verification_channel="sms",
            masked_target=masked,
            phone_e164=user.phone_e164,
            message="Mobile number is already verified.",
        )

    if payload.phone:
        try:
            updated_e164 = normalize_ph_phone(payload.phone)
        except ValueError as err:
            raise HTTPException(status_code=422, detail=str(err)) from err
        if updated_e164 != user.phone_e164:
            user.phone_e164 = updated_e164
            user.phone = updated_e164
            # Allow immediate send to the corrected number if not locked out.
            user.sms_verification_last_sent_at = None

    if not user.phone_e164:
        try:
            user.phone_e164 = normalize_ph_phone(user.phone)
        except ValueError as err:
            raise HTTPException(status_code=422, detail=str(err)) from err

    now = _now_utc()
    if user.sms_verification_locked_until is not None:
        locked_until = _as_utc(user.sms_verification_locked_until)
        if now < locked_until:
            remaining = int((locked_until - now).total_seconds())
            raise HTTPException(
                status_code=429,
                detail=f"Too many failed SMS attempts. Try again in {remaining} seconds.",
            )
        user.sms_verification_locked_until = None
        user.sms_verification_attempts = 0

    if user.sms_verification_last_sent_at is not None:
        elapsed = (now - _as_utc(user.sms_verification_last_sent_at)).total_seconds()
        if elapsed < OTP_COOLDOWN_SECONDS:
            remaining = int(OTP_COOLDOWN_SECONDS - elapsed)
            return OtpSendResponse(
                status="cooldown_active",
                verification_channel="sms",
                masked_target=mask_phone(user.phone_e164),
                phone_e164=user.phone_e164,
                message=f"Please wait {remaining} seconds before requesting another SMS code.",
                retry_after_seconds=remaining,
            )

    code = f"{secrets.randbelow(900000) + 100000}"
    user.sms_verification_code_hash = _otp_hash("sms", user.id, code)
    user.sms_verification_expires_at = now + timedelta(seconds=OTP_TTL_SECONDS)
    user.sms_verification_attempts = 0
    user.sms_verification_last_sent_at = now
    user.sms_verification_locked_until = None

    try:
        await send_sms_otp(user.phone_e164, code)
    except HTTPException:
        db.rollback()
        raise
    db.commit()

    masked = mask_phone(user.phone_e164)
    return OtpSendResponse(
        status="sent",
        verification_channel="sms",
        masked_target=masked,
        phone_e164=user.phone_e164,
        message=f"SMS verification code sent to {masked}.",
        retry_after_seconds=OTP_COOLDOWN_SECONDS,
        expires_in_seconds=OTP_TTL_SECONDS,
    )


@router.post(
    "/verify/sms/confirm",
    response_model=OtpConfirmResponse,
    responses={
        400: {"description": "No active SMS code, expired code, or incorrect code."},
        401: {"description": "Missing or expired registration token or session."},
        429: {"description": "Too many failed SMS attempts (15-minute lockout)."},
        503: {"description": "Could not finalize account confirmation in Supabase Auth."},
    },
)
async def confirm_sms_verification_code(
    payload: OtpConfirmRequest,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)] = None,
    db: Session = Depends(get_db),
) -> OtpConfirmResponse:
    """Confirm a Grower's 6-digit TextBee SMS OTP and unlock immediate Email+Password sign-in.

    Validates the 6-digit code in constant time with 10-minute expiry and 5-attempt /
    15-minute lockout protection. Upon success, stamps phone_verified_at on public.users
    (leaving onboarding_email_verified_at honest) and confirms the Supabase Auth identity
    via Admin API so the grower can sign in immediately without an extra email step.
    """
    user = await _resolve_otp_user(payload.registration_token, credentials, db)
    if user.phone_verified_at is not None:
        return OtpConfirmResponse(
            status="already_verified",
            verification_channel="sms",
            message="Mobile number is already verified. You can sign in now.",
            can_sign_in=True,
            phone_verified=True,
            email_verified=bool(user.onboarding_email_verified_at),
        )

    now = _now_utc()
    if user.sms_verification_locked_until is not None:
        locked_until = _as_utc(user.sms_verification_locked_until)
        if now < locked_until:
            remaining = int((locked_until - now).total_seconds())
            raise HTTPException(
                status_code=429,
                detail=f"Too many failed attempts. SMS verification locked for {remaining} seconds.",
            )
        user.sms_verification_locked_until = None
        user.sms_verification_attempts = 0

    if not user.sms_verification_code_hash or user.sms_verification_expires_at is None:
        raise HTTPException(status_code=400, detail="No active SMS code found. Request a new code.")

    if now > _as_utc(user.sms_verification_expires_at):
        raise HTTPException(status_code=400, detail="SMS code has expired. Request a new code.")

    submitted = _otp_hash("sms", user.id, payload.code)
    if hmac.compare_digest(submitted, user.sms_verification_code_hash):
        await confirm_supabase_user(
            user.google_subject,
            email_confirm=True,
            phone_e164=user.phone_e164,
            phone_confirm=True,
        )
        user.phone_verified_at = now
        user.sms_verification_code_hash = None
        user.sms_verification_expires_at = None
        user.sms_verification_attempts = 0
        user.sms_verification_locked_until = None
        db.commit()
        return OtpConfirmResponse(
            status="verified",
            verification_channel="sms",
            message="Mobile number verified. Your grower application is queued for administrator approval.",
            can_sign_in=True,
            phone_verified=True,
            email_verified=bool(user.onboarding_email_verified_at),
        )

    user.sms_verification_attempts += 1
    if user.sms_verification_attempts >= OTP_MAX_ATTEMPTS:
        user.sms_verification_locked_until = now + timedelta(seconds=OTP_LOCKOUT_SECONDS)
        db.commit()
        raise HTTPException(
            status_code=429,
            detail="Too many failed attempts. SMS verification locked for 15 minutes.",
        )

    db.commit()
    remaining = OTP_MAX_ATTEMPTS - user.sms_verification_attempts
    raise HTTPException(
        status_code=400,
        detail=f"Invalid SMS code. {remaining} attempt{'s' if remaining != 1 else ''} remaining.",
    )


@router.post(
    "/verify/email/send",
    response_model=OtpSendResponse,
    responses={
        401: {"description": "Missing or expired registration token or session."},
        429: {"description": "Email verification temporarily locked or network rate-limited."},
        503: {"description": "Gmail SMTP delivery is unconfigured or failed."},
    },
)
async def send_email_verification_otp(
    payload: OtpSendRequest,
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)] = None,
    db: Session = Depends(get_db),
) -> OtpSendResponse:
    """Send or resend a 6-digit Gmail SMTP email verification code for an Evaluator account.

    Accepts either the short-lived registration_token from /api/v1/auth/register or an
    authenticated Supabase bearer session. Enforces a 60-second resend cooldown, 10-minute
    code expiry and 15-minute lockout after five failed confirmations. Never calls TextBee.
    """
    _rate_limit_ip(db, request, "email_otp", limit=12, window_minutes=15)
    user = await _resolve_otp_user(payload.registration_token, credentials, db)

    if user.onboarding_email_verified_at is not None:
        return OtpSendResponse(
            status="already_verified",
            verification_channel="email",
            masked_target=mask_email(user.email),
            message="Email address is already verified.",
        )

    now = _now_utc()
    if user.verification_locked_until is not None:
        locked_until = _as_utc(user.verification_locked_until)
        if now < locked_until:
            remaining = int((locked_until - now).total_seconds())
            raise HTTPException(
                status_code=429,
                detail=f"Too many failed attempts. Email verification locked for {remaining} seconds.",
            )
        user.verification_locked_until = None
        user.verification_attempts = 0

    if user.verification_last_sent_at is not None:
        elapsed = (now - _as_utc(user.verification_last_sent_at)).total_seconds()
        if elapsed < OTP_COOLDOWN_SECONDS:
            remaining = int(OTP_COOLDOWN_SECONDS - elapsed)
            return OtpSendResponse(
                status="cooldown_active",
                verification_channel="email",
                masked_target=mask_email(user.email),
                message=f"Please wait {remaining} seconds before requesting another email code.",
                retry_after_seconds=remaining,
            )

    code = f"{secrets.randbelow(900000) + 100000}"
    user.verification_code_hash = _otp_hash("email", user.id, code)
    user.verification_expires_at = now + timedelta(seconds=OTP_TTL_SECONDS)
    user.verification_attempts = 0
    user.verification_last_sent_at = now
    user.verification_locked_until = None

    try:
        _send_email_otp_sync(user.email, code)
    except HTTPException:
        db.rollback()
        raise
    db.commit()

    masked = mask_email(user.email)
    return OtpSendResponse(
        status="sent",
        verification_channel="email",
        masked_target=masked,
        message=f"Verification code sent to {masked}.",
        retry_after_seconds=OTP_COOLDOWN_SECONDS,
        expires_in_seconds=OTP_TTL_SECONDS,
    )


@router.post(
    "/verify/email/confirm",
    response_model=OtpConfirmResponse,
    responses={
        400: {"description": "No active email code, expired code, or incorrect code."},
        401: {"description": "Missing or expired registration token or session."},
        429: {"description": "Too many failed email attempts (15-minute lockout)."},
        503: {"description": "Could not finalize account confirmation in Supabase Auth."},
    },
)
async def confirm_email_verification_otp(
    payload: OtpConfirmRequest,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)] = None,
    db: Session = Depends(get_db),
) -> OtpConfirmResponse:
    """Confirm an Evaluator's 6-digit Gmail SMTP OTP and unlock immediate sign-in.

    Validates the 6-digit code in constant time with 10-minute expiry and 5-attempt /
    15-minute lockout protection. Upon success, stamps onboarding_email_verified_at on
    public.users and confirms the Supabase Auth user via Admin API so the evaluator can
    sign in immediately and view their queued application.
    """
    user = await _resolve_otp_user(payload.registration_token, credentials, db)
    if user.onboarding_email_verified_at is not None:
        return OtpConfirmResponse(
            status="already_verified",
            verification_channel="email",
            message="Email address is already verified. You can sign in now.",
            can_sign_in=True,
            phone_verified=bool(user.phone_verified_at),
            email_verified=True,
        )

    now = _now_utc()
    if user.verification_locked_until is not None:
        locked_until = _as_utc(user.verification_locked_until)
        if now < locked_until:
            remaining = int((locked_until - now).total_seconds())
            raise HTTPException(
                status_code=429,
                detail=f"Too many failed attempts. Email verification locked for {remaining} seconds.",
            )
        user.verification_locked_until = None
        user.verification_attempts = 0

    if not user.verification_code_hash or user.verification_expires_at is None:
        raise HTTPException(status_code=400, detail="No active email code found. Request a new code.")

    if now > _as_utc(user.verification_expires_at):
        raise HTTPException(status_code=400, detail="Verification code has expired. Request a new code.")

    submitted = _otp_hash("email", user.id, payload.code)
    if hmac.compare_digest(submitted, user.verification_code_hash):
        await confirm_supabase_user(user.google_subject, email_confirm=True)
        user.onboarding_email_verified_at = now
        user.verification_code_hash = None
        user.verification_expires_at = None
        user.verification_attempts = 0
        user.verification_locked_until = None
        db.commit()
        return OtpConfirmResponse(
            status="verified",
            verification_channel="email",
            message="Email verified. Your evaluator application is queued for administrator approval.",
            can_sign_in=True,
            phone_verified=bool(user.phone_verified_at),
            email_verified=True,
        )

    user.verification_attempts += 1
    if user.verification_attempts >= OTP_MAX_ATTEMPTS:
        user.verification_locked_until = now + timedelta(seconds=OTP_LOCKOUT_SECONDS)
        db.commit()
        raise HTTPException(
            status_code=429,
            detail="Too many failed attempts. Email verification locked for 15 minutes.",
        )

    db.commit()
    remaining = OTP_MAX_ATTEMPTS - user.verification_attempts
    raise HTTPException(
        status_code=400,
        detail=f"Invalid verification code. {remaining} attempt{'s' if remaining != 1 else ''} remaining.",
    )
