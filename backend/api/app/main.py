"""FastAPI application and authenticated API endpoints."""

import hashlib
import hmac
import logging
import os
import re
import secrets
import smtplib
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage

from fastapi import Depends, FastAPI, HTTPException, Response, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, func, or_, select, text, update
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError

from app.auth import (
    Principal,
    audit_actor_kwargs,
    get_admin_bootstrap,
    get_current_admin,
    get_current_user,
    grant_actor_kwargs,
    invite_supabase_admin,
    is_admin_record,
    sync_supabase_user_email,
)
from app.config import settings
from app.db import get_db
from app.models import AccessRequest, ActivityLog, Admin, Batch, Device, EvaluatorAccess, TelemetryReading, User
from app.devices import router as device_router
from app.marketplace import router as marketplace_router
from app.registration import router as registration_router
from app.workflows import router as workflow_router
from app.mobile_api import router as mobile_router
from app.admin_console import hydrate_accounts_batched, router as admin_console_router
from app.permissions import PERMISSIONS, canonical_role, require_permission
from app.mqtt import bridge
from app.api_documentation import API_DESCRIPTION, API_TAGS, install_openapi_docs
from app.docs_portal import install_docs_portal
from app.monitoring import ConnectionsResponse, ReadinessResponse, connection_snapshot, readiness_probe

logger = logging.getLogger(__name__)

@asynccontextmanager
async def lifespan(app: FastAPI):
    bridge.start()
    try:
        yield
    finally:
        bridge.stop()


app = FastAPI(
    title="SproutSync API",
    version="0.3.0",
    docs_url=None,
    description=API_DESCRIPTION,
    openapi_tags=API_TAGS,
    swagger_ui_parameters={
        "filter": True,
        "displayRequestDuration": True,
        "persistAuthorization": False,
        "tryItOutEnabled": False,
        "validatorUrl": None,
        "defaultModelsExpandDepth": 0,
    },
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_allowed_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["Authorization", "Content-Type", "Accept", "X-Requested-With",
                   "X-Client-Platform", "X-App-Version", "X-Client-Timezone",
                   "Idempotency-Key", "X-Request-ID", "Cache-Control", "Pragma"],
)
app.include_router(device_router)
app.include_router(marketplace_router)
app.include_router(admin_console_router)
app.include_router(registration_router)
app.include_router(workflow_router)
app.include_router(mobile_router)


def require_operator(user: Principal = Depends(get_current_user)) -> Principal:
    """Enforce operational access even when the HTTP API bypasses browser RLS."""
    if user.role not in ("operator", "admin", "superadmin"):
        raise HTTPException(status_code=403, detail="Operator access required")
    return user


require_grower = require_permission("batches.manage")


@app.get("/api/v1/auth/capabilities", tags=["auth"])
def auth_capabilities(user: Principal = Depends(get_current_user)):
    """Return canonical application capabilities for the verified active session.

    Legacy superadmin accounts map to administrator permissions. Unknown and
    inactive identities receive no capabilities. Resource ownership and evaluator
    grants remain additional requirements on every protected operation.
    """
    role = canonical_role(user.role)
    return {
        "role": role,
        "permissions": sorted(PERMISSIONS.get(role, ())) if user.is_active else [],
        "scope": "fleet" if role == "admin" else "own" if role == "operator" else "granted" if role == "evaluator" else "public",
    }


def require_superadmin(user: Principal = Depends(get_current_user)) -> Principal:
    """Enforce Superadmin or Admin authorization."""
    if user.role not in ("superadmin", "admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Superadmin access required"
        )
    return user


class HealthResponse(BaseModel):
    """Process liveness response."""

    status: str
    service: str


def send_verification_email(to_email: str, code: str) -> None:
    """Send an onboarding 6-digit OTP verification email via Google SMTP."""
    smtp_email = settings.google_smtp_email
    smtp_password = settings.clean_google_app_password
    if not smtp_email or not smtp_password:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Verification email delivery is not configured. Set GOOGLE_SMTP_EMAIL and GOOGLE_APP_PASSWORD on the server.",
        )

    msg = EmailMessage()
    msg["Subject"] = "SproutSync - Your Verification Code"
    msg["From"] = f"SproutSync <{smtp_email}>"
    msg["To"] = to_email
    msg.set_content(
        f"Welcome to SproutSync!\n\nYour 6-digit verification code is: {code}\n\nThis code will expire in 10 minutes.\nIf you did not request this code, you can safely ignore this email."
    )
    msg.add_alternative(
        f"""\
<!DOCTYPE html>
<html>
  <body style="font-family: sans-serif; color: #111; line-height: 1.5; padding: 20px;">
    <h2>Welcome to SproutSync</h2>
    <p>Please enter the following 6-digit verification code to complete your email verification:</p>
    <div style="font-size: 28px; font-weight: bold; letter-spacing: 4px; color: #16a34a; padding: 12px 0;">
      {code}
    </div>
    <p style="font-size: 14px; color: #666;">This code expires in 10 minutes. If you did not request this, please disregard this email.</p>
  </body>
</html>
""",
        subtype="html",
    )

    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as server:
        server.starttls()
        server.login(smtp_email, smtp_password)
        server.send_message(msg)


class UserResponse(BaseModel):
    """Safe public representation of an authenticated user."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    display_name: str
    first_name: str = ""
    last_name: str = ""
    organization: str = ""
    phone: str = ""
    phone_e164: str | None = None
    phone_verified: bool = False
    email_verified: bool = False
    has_password: bool = False
    providers: list[str] = Field(default_factory=list)
    avatar_url: str | None = None
    role: str
    registration_provider: str = "email"
    profile_complete: bool = False
    onboarding_email_verified_at: datetime | None = None


class AdminProfileResponse(BaseModel):
    """Safe representation of an administrator identity stored in public.admins."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    display_name: str
    first_name: str = ""
    last_name: str = ""
    organization: str = "SproutSync Administration"
    phone: str = ""
    avatar_url: str | None = None
    admin_level: str
    role: str
    is_active: bool = True
    mfa_enrolled: bool = False
    aal: str = "aal1"
    mfa_enrolled_at: datetime | None = None
    invited_by: int | None = None
    created_at: datetime | None = None


class AdminInviteRequest(BaseModel):
    """Payload to invite a new administrator into the dedicated public.admins table."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    email: str = Field(min_length=5, max_length=320)
    first_name: str = Field(min_length=1, max_length=80)
    last_name: str = Field(default="", max_length=80)
    organization: str = Field(default="SproutSync Administration", max_length=160)
    admin_level: str = Field(default="admin", pattern="^(admin|superadmin)$")


class AdminUpdateRequest(BaseModel):
    """Payload for a superadmin to update an administrator record in public.admins."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    first_name: str | None = Field(default=None, min_length=1, max_length=80)
    last_name: str | None = Field(default=None, max_length=80)
    organization: str | None = Field(default=None, max_length=160)
    phone: str | None = Field(default=None, max_length=40)
    admin_level: str | None = Field(default=None, pattern="^(admin|superadmin)$")
    is_active: bool | None = None


def _serialize_user_response(principal: Principal) -> UserResponse:
    providers = list(getattr(principal, "_auth_providers", None) or [])
    has_password = bool(getattr(principal, "_auth_has_password", False))
    if not providers and principal.registration_provider:
        providers = [principal.registration_provider]
        if principal.registration_provider == "email":
            has_password = True
    return UserResponse(
        id=principal.id,
        email=principal.email,
        display_name=principal.display_name,
        first_name=principal.first_name,
        last_name=principal.last_name,
        organization=principal.organization,
        phone=principal.phone,
        phone_e164=principal.phone_e164,
        phone_verified=bool(principal.phone_verified_at),
        email_verified=bool(principal.onboarding_email_verified_at),
        has_password=has_password,
        providers=providers,
        avatar_url=principal.avatar_url,
        role=principal.role,
        registration_provider=principal.registration_provider,
        profile_complete=principal.profile_complete,
        onboarding_email_verified_at=principal.onboarding_email_verified_at,
    )


def _serialize_admin_response(admin: Admin) -> AdminProfileResponse:
    return AdminProfileResponse(
        id=admin.id,
        email=admin.email,
        display_name=admin.display_name,
        first_name=admin.first_name,
        last_name=admin.last_name,
        organization=admin.organization,
        phone=admin.phone,
        avatar_url=admin.avatar_url,
        admin_level=admin.admin_level,
        role=admin.admin_level,
        is_active=admin.is_active,
        mfa_enrolled=bool(getattr(admin, "_auth_mfa_enrolled", admin.mfa_enrolled_at is not None)),
        aal=str(getattr(admin, "_auth_aal", "aal2" if admin.mfa_enrolled_at else "aal1")),
        mfa_enrolled_at=admin.mfa_enrolled_at,
        invited_by=admin.invited_by,
        created_at=admin.created_at,
    )


class ProfileUpdateRequest(BaseModel):
    """Payload to save user personal details."""

    first_name: str = Field(min_length=1, max_length=80)
    last_name: str = Field(default="", max_length=80)
    organization: str = Field(default="", max_length=160)
    phone: str = Field(default="", max_length=40)


class VerifySendResponse(BaseModel):
    """Result of requesting a verification OTP email."""

    status: str
    message: str
    email: str | None = None
    retry_after_seconds: int | None = None
    expires_in_seconds: int | None = None


class VerifyConfirmRequest(BaseModel):
    """Verification code submission."""

    code: str = Field(min_length=6, max_length=8)


class VerifyConfirmResponse(BaseModel):
    """Result of confirming a verification OTP code."""

    status: str
    message: str
    attempts_remaining: int | None = None
    user: UserResponse | None = None


class BatchCreateRequest(BaseModel):
    """Validated fields required to create a grower batch."""

    model_config = ConfigDict(json_schema_extra={"examples": [{
        "code": "MB-EXAMPLE-001", "seed_type": "Mung beans", "seed_weight_grams": 250,
        "stage": "soaking", "started_at": "2026-11-11T08:00:00+08:00",
        "target_harvest_at": "2026-11-15T08:00:00+08:00",
        "notes": "Example only; replace dates and code before saving.",
    }]})

    code: str = Field(min_length=1, max_length=64)
    seed_type: str = Field(default="Mung beans", min_length=1, max_length=120)
    seed_weight_grams: float | None = Field(default=None, gt=0)
    stage: str = Field(
        default="soaking", pattern="^(soaking|rinsing|growing|ready|harvested)$"
    )
    started_at: datetime
    target_harvest_at: datetime | None = None
    notes: str | None = Field(default=None, max_length=2000)


class BatchUpdateRequest(BaseModel):
    """Optional lifecycle fields that a grower may update."""

    stage: str | None = Field(
        default=None, pattern="^(soaking|rinsing|growing|ready|harvested)$"
    )
    status: str | None = Field(default=None, pattern="^(active|archived)$")
    target_harvest_at: datetime | None = None
    notes: str | None = Field(default=None, max_length=2000)


class BatchResponse(BaseModel):
    """Safe API representation of a production batch."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    owner_id: int
    code: str
    seed_type: str
    seed_weight_grams: float | None
    stage: str
    status: str
    started_at: datetime
    target_harvest_at: datetime | None
    notes: str | None


@app.get("/", include_in_schema=False)
@app.get("/health", response_model=HealthResponse, include_in_schema=False)
@app.get("/api/v1/health", response_model=HealthResponse, tags=["health"])
def health(response: Response) -> HealthResponse:
    """Check whether the API process responds (public).

    Returns 200 without querying the database or broker. Use this for process
    restart checks. Use /api/v1/ready for database/schema readiness and the
    protected /api/v1/system/connections for other service diagnostics.
    """
    revision = os.getenv("RENDER_GIT_COMMIT", "")
    if re.fullmatch(r"[0-9a-f]{40}", revision):
        response.headers["X-SproutSync-Revision"] = revision
    response.headers["Cache-Control"] = "no-store"
    return HealthResponse(status="ok", service="sproutsync-api")


@app.get(
    "/api/v1/ready", response_model=ReadinessResponse, tags=["health"],
    responses={503: {"model": ReadinessResponse, "description": "Database unavailable, unconfigured or migration stamp does not match this release."}},
)
def readiness(response: Response) -> ReadinessResponse:
    """Check database and migration readiness (public, read-only).

    Returns 200 when a read-only SELECT succeeds and the Alembic stamp matches
    this release, otherwise 503 with redacted check statuses. The probe caches
    results for ten seconds, uses a three-second connection timeout and a
    two-second SQL statement timeout. It never runs migrations or changes data.
    This is not an OAuth, SMTP, Realtime or live ESP32 test.
    """
    result = readiness_probe.check()
    response.status_code = 200 if result.status == "ready" else 503
    response.headers["Cache-Control"] = "no-store"
    return result


@app.get("/api/v1/system/connections", response_model=ConnectionsResponse, tags=["system"])
async def system_connections(
    response: Response,
    _admin: User = Depends(require_superadmin),
    readiness: ReadinessResponse = Depends(readiness_probe.check),
) -> ConnectionsResponse:
    """Inspect service connections (superadmin/admin only, read-only).

    Checks cached database/schema readiness, Supabase Auth health and Data API
    reachability (three-second HTTP timeouts), and this process's MQTT state.
    Data API reachability requires the expected anonymous permission denial for
    protected migration metadata with limit=0; a generic 401 is not success.
    Returns 200 with status 'ok' or 'degraded'; inspect every check. Optional SMTP
    is configuration-only, not a delivery test. Disabled MQTT is reported, not
    treated as connected. No credentials, broker URLs or account records are
    returned. This does not test Realtime subscriptions, database write privileges,
    MQTT packet ingestion or sensor accuracy; use an authorized devices/live
    snapshot for chamber status. No commands or verification emails are sent.
    """
    response.headers["Cache-Control"] = "no-store"
    return await connection_snapshot(readiness)


@app.get("/api/v1/batches", response_model=list[BatchResponse], tags=["batches"])
def list_batches(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[BatchResponse]:
    """List batches in the caller's workspace (active signed-in user).

    Operators receive their own active and archived batches; evaluators receive
    batches from granted operators; admins/superadmins receive all batches.
    Pending users and evaluators without a grant receive an empty 200 list.
    Ordered by start date and ID descending. Currently unpaginated.
    """
    query = select(Batch).order_by(Batch.started_at.desc(), Batch.id.desc())
    if user.role in ("superadmin", "admin"):
        # Superadmin audits all batches across the entire fleet
        return [BatchResponse.model_validate(batch) for batch in db.scalars(query).all()]
    elif user.role == "evaluator":
        owners = db.scalars(
            text(
                "SELECT owner_id FROM evaluator_access WHERE evaluator_id = :uid OR (evaluator_id IS NULL AND lower(evaluator_email) = :email)"
            ),
            {"uid": user.id, "email": user.email.lower()},
        ).all()
        # Strictly visible owners from grants only - zero grants means zero batches returned
        if not owners:
            return []
        query = query.where(Batch.owner_id.in_(owners))
    elif user.role == "operator":
        # Operator sees own batches
        query = query.where(Batch.owner_id == user.id)
    else:
        # Pending users or unknown roles see zero batches
        return []
    return [BatchResponse.model_validate(batch) for batch in db.scalars(query).all()]



@app.post(
    "/api/v1/batches",
    response_model=BatchResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["batches"],
)
def create_batch(
    payload: BatchCreateRequest,
    user: User = Depends(require_grower),
    db: Session = Depends(get_db),
) -> BatchResponse:
    """Create a production batch (owning operator only).

    Saves a real batch owned by the caller and returns 201. Replace the example
    code and dates with actual batch details; include timezone offsets in dates.
    Optional weights must be positive. Does not start irrigation or operate the
    ESP32. This is a write operation, not a connectivity test.
    """
    batch = Batch(owner_id=user.id, **payload.model_dump())
    db.add(batch)
    db.commit()
    db.refresh(batch)
    return BatchResponse.model_validate(batch)


@app.patch("/api/v1/batches/{batch_id}", response_model=BatchResponse, tags=["batches"],
           responses={404: {"description": "Batch is missing or not owned by the caller."}})
def update_batch(
    batch_id: int,
    payload: BatchUpdateRequest,
    user: User = Depends(require_grower),
    db: Session = Depends(get_db),
) -> BatchResponse:
    """Update a batch owned by the caller (operator only).

    Only submitted fields change. Ownership cannot be transferred here. Even an
    operator must own the target batch; missing/foreign batches return 404.
    Stage/status changes are persisted and do not command hardware.
    """
    query = select(Batch).where(Batch.id == batch_id)
    query = query.where(Batch.owner_id == user.id)
    batch = db.scalar(query)
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Batch not found"
        )
    if batch.tray_id is not None:
        raise HTTPException(409, "Use the tray workflow to update this batch")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(batch, field, value)
    db.commit()
    db.refresh(batch)
    return BatchResponse.model_validate(batch)


@app.post(
    "/api/v1/batches/{batch_id}/archive", response_model=BatchResponse, tags=["batches"],
    responses={404: {"description": "Batch is missing or not owned by the caller."}},
)
def archive_batch(
    batch_id: int,
    user: User = Depends(require_grower),
    db: Session = Depends(get_db),
) -> BatchResponse:
    """Archive the caller's batch without deleting its history (operator only).

    Sets status to archived and returns the saved batch. The operator
    must own the target batch. Missing or foreign batch returns 404; repeating
    the operation keeps it archived. No physical hardware action is sent.
    """
    query = select(Batch).where(Batch.id == batch_id)
    query = query.where(Batch.owner_id == user.id)
    batch = db.scalar(query)
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Batch not found"
        )
    if batch.tray_id is not None:
        raise HTTPException(409, "Complete the tray workflow before archiving")
    batch.status = "archived"
    db.commit()
    db.refresh(batch)
    return BatchResponse.model_validate(batch)


@app.get("/api/v1/auth/me", response_model=UserResponse, tags=["auth"])
def auth_me(user: Principal = Depends(get_current_user)) -> UserResponse:
    """Check the signed-in Supabase identity and assigned application role.

    Requires an access token for a verified-email, active account. The backend
    verifies it against this project's Supabase Auth, then creates/updates the
    local identity projection if needed. A first-time account normally has role
    pending. Use this after Swagger Authorize; 401 means invalid/expired session,
    403 means account requirements failed, 503 means Auth configuration/service
    unavailable. No database/service-role/MQTT key should be supplied as a token.
    """
    return _serialize_user_response(user)


@app.get("/api/v1/admin/me", response_model=AdminProfileResponse, tags=["superadmin"])
def admin_me(admin: Admin = Depends(get_admin_bootstrap)) -> AdminProfileResponse:
    """Check the signed-in administrator profile and MFA assurance state (admins table only).

    Resolves the Supabase bearer token strictly against the dedicated public.admins
    table without touching public.users. Returns mfa_enrolled and current aal so the
    separated Admin Console can enforce mandatory TOTP enrollment or verification
    before unlocking operational pages. Non-administrators always receive 403.
    """
    return _serialize_admin_response(admin)


@app.get("/api/v1/admin/admins", response_model=list[AdminProfileResponse], tags=["superadmin"])
def list_admins(
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> list[AdminProfileResponse]:
    """List administrator accounts from the dedicated public.admins table (aal2 admin only).

    Requires an active administrator authenticated with a verified TOTP second factor.
    Returns administrator roster metadata including active status, admin level and
    MFA enrollment timestamps. Regular grower, evaluator and pending accounts are
    never listed here and always receive 403.
    """
    rows = db.scalars(select(Admin).order_by(Admin.id.asc())).all()
    return [_serialize_admin_response(row) for row in rows]


@app.post(
    "/api/v1/admin/invite",
    response_model=AdminProfileResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["superadmin"],
    responses={
        409: {"description": "An administrator or Supabase identity with this email already exists."},
        422: {"description": "Invalid email address or administrator fields."},
    },
)
async def invite_admin(
    payload: AdminInviteRequest,
    current_admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> AdminProfileResponse:
    """Invite a new administrator into the dedicated public.admins table (aal2 admin only).

    Requires an active administrator with verified TOTP aal2 assurance and the
    server-only Supabase service-role key. Sends a single-use Supabase Auth invite
    redirecting to the separated Admin Console (/accept-invite), creates the linked
    public.admins record attributed to invited_by, and writes an immutable audit log.
    """
    clean_email = payload.email.lower().strip()
    if "@" not in clean_email or "." not in clean_email.split("@")[-1]:
        raise HTTPException(status_code=422, detail="Enter a valid administrator email address.")
    if db.scalar(select(Admin).where(func.lower(Admin.email) == clean_email)) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An administrator with this email already exists.",
        )

    full_name = f"{payload.first_name.strip()} {payload.last_name.strip()}".strip()
    redirect_to = f"{settings.admin_frontend_url.rstrip('/')}/accept-invite"
    invited = await invite_supabase_admin(
        email=clean_email,
        redirect_to=redirect_to,
        user_metadata={"full_name": full_name, "invited_as": payload.admin_level},
    )

    new_admin = Admin(
        auth_user_id=str(invited["id"]),
        email=clean_email,
        display_name=full_name,
        first_name=payload.first_name.strip(),
        last_name=payload.last_name.strip(),
        organization=payload.organization.strip() or "SproutSync Administration",
        admin_level=payload.admin_level,
        is_active=True,
        invited_by=current_admin.id,
    )
    db.add(new_admin)
    db.flush()
    db.add(
        ActivityLog(
            owner_id=None,
            action="admin_invited",
            resource=f"admins:{new_admin.id}:{new_admin.admin_level}:{new_admin.email}",
            **audit_actor_kwargs(current_admin),
        )
    )
    db.commit()
    db.refresh(new_admin)
    return _serialize_admin_response(new_admin)


@app.patch(
    "/api/v1/admin/admins/{admin_id}",
    response_model=AdminProfileResponse,
    tags=["superadmin"],
    responses={
        403: {"description": "Only active superadmins can modify administrator accounts."},
        404: {"description": "Administrator record not found."},
        409: {"description": "Cannot deactivate or demote yourself or the last active superadmin."},
    },
)
def update_admin_account(
    admin_id: int,
    payload: AdminUpdateRequest,
    current_admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> AdminProfileResponse:
    """Update an administrator's level, active status, or profile details (aal2 superadmin only).

    Requires an active superadmin with verified TOTP aal2 assurance. Enforces
    self-protection and last-active-superadmin guards (returning 409 on lockout
    attempts, 403 for non-superadmin callers, and 404 for unknown records) and
    writes an immutable ActivityLog entry attributed to the acting administrator.
    """
    if current_admin.admin_level != "superadmin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only superadmins can manage administrator accounts.",
        )

    db.scalars(
        select(Admin).where(Admin.is_active.is_(True)).order_by(Admin.id.asc()).with_for_update()
    ).all()
    target = db.scalar(select(Admin).where(Admin.id == admin_id).with_for_update())
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Administrator account not found.",
        )

    changes: list[str] = []
    if payload.is_active is False and target.id == current_admin.id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ask another superadmin to deactivate your own administrator account.",
        )
    if (
        payload.admin_level is not None
        and payload.admin_level != target.admin_level
        and target.id == current_admin.id
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ask another superadmin to change your own administrator level.",
        )

    would_lose_superadmin = target.admin_level == "superadmin" and target.is_active and (
        payload.is_active is False or payload.admin_level == "admin"
    )
    if would_lose_superadmin:
        remaining = db.scalar(
            select(func.count(Admin.id)).where(
                Admin.admin_level == "superadmin",
                Admin.is_active.is_(True),
                Admin.id != target.id,
            )
        )
        if not remaining or remaining <= 0:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot demote or deactivate the last active superadmin.",
            )

    if payload.first_name is not None:
        target.first_name = payload.first_name.strip()
        changes.append("first_name")
    if payload.last_name is not None:
        target.last_name = payload.last_name.strip()
        changes.append("last_name")
    if payload.first_name is not None or payload.last_name is not None:
        full_name = f"{target.first_name} {target.last_name}".strip()
        if full_name:
            target.display_name = full_name
    if payload.organization is not None:
        target.organization = payload.organization.strip() or "SproutSync Administration"
        changes.append("organization")
    if payload.phone is not None:
        target.phone = payload.phone.strip()
        changes.append("phone")
    if payload.admin_level is not None and payload.admin_level != target.admin_level:
        changes.append(f"level:{target.admin_level}->{payload.admin_level}")
        target.admin_level = payload.admin_level
    if payload.is_active is not None and payload.is_active != target.is_active:
        changes.append("reactivated" if payload.is_active else "deactivated")
        target.is_active = payload.is_active

    db.add(
        ActivityLog(
            owner_id=None,
            action="admin_updated",
            resource=f"admins:{target.id}:{target.email}:{','.join(changes) or 'noop'}",
            **audit_actor_kwargs(current_admin),
        )
    )
    db.commit()
    db.refresh(target)
    return _serialize_admin_response(target)


@app.post("/api/v1/auth/profile", response_model=UserResponse, tags=["auth"])
def update_profile(
    payload: ProfileUpdateRequest,
    user: Principal = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Save the current user's profile (any active signed-in user).

    Updates name, organization and phone and marks the local profile complete.
    Supabase email verification already occurs in the authentication dependency;
    this endpoint does not send an email or change the caller's role.
    """
    user.first_name = payload.first_name.strip()
    user.last_name = payload.last_name.strip()
    user.display_name = f"{user.first_name} {user.last_name}".strip()
    user.organization = payload.organization.strip()
    user.phone = payload.phone.strip()
    if not is_admin_record(user):
        user.profile_complete = True
        if user.onboarding_email_verified_at is None and user.phone_verified_at is None:
            user.onboarding_email_verified_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(user)
    return _serialize_user_response(user)


@app.post(
    "/api/v1/auth/verify/send",
    response_model=VerifySendResponse,
    tags=["auth"],
    responses={503: {"description": "SMTP delivery or Supabase authentication unavailable/unconfigured."}},
)
def send_verification_code(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> VerifySendResponse:
    """Send an optional onboarding OTP email (signed-in user; may send real email).

    Already-verified accounts return already_verified without sending. Otherwise
    uses the server SMTP configuration, with a 60-second resend cooldown and
    ten-minute expiry. Cooldown is a 200 response with status cooldown_active;
    inspect status rather than assuming every 200 sent mail. SMTP unconfigured
    or delivery failure returns 503. Supabase's own Auth emails are a separate
    service. Do not call repeatedly as a connectivity test.
    """
    if user.onboarding_email_verified_at is not None:
        return VerifySendResponse(
            status="already_verified",
            message="Email address is already verified.",
            email=user.email,
        )

    now = datetime.now(timezone.utc)
    if user.verification_last_sent_at is not None:
        last_sent = user.verification_last_sent_at
        if last_sent.tzinfo is None:
            last_sent = last_sent.replace(tzinfo=timezone.utc)
        elapsed = (now - last_sent).total_seconds()
        if elapsed < 60:
            remaining = int(60 - elapsed)
            return VerifySendResponse(
                status="cooldown_active",
                message=f"Please wait {remaining} seconds before requesting a new code.",
                email=user.email,
                retry_after_seconds=remaining,
            )

    code = f"{secrets.randbelow(900000) + 100000}"
    code_hash = hashlib.sha256(code.encode("utf-8")).hexdigest()

    user.verification_code_hash = code_hash
    user.verification_expires_at = now + timedelta(minutes=10)
    user.verification_attempts = 0
    user.verification_last_sent_at = now
    user.verification_locked_until = None

    try:
        send_verification_email(user.email, code)
    except HTTPException:
        db.rollback()
        raise
    except (smtplib.SMTPException, OSError) as err:
        db.rollback()
        logger.warning("Verification email delivery failed (%s)", type(err).__name__)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Failed to send verification email. Please verify SMTP settings.",
        ) from err
    db.commit()

    return VerifySendResponse(
        status="sent",
        message="Verification code sent successfully.",
        email=user.email,
        expires_in_seconds=600,
        retry_after_seconds=60,
    )


@app.post(
    "/api/v1/auth/verify/confirm",
    response_model=VerifyConfirmResponse,
    tags=["auth"],
    responses={400: {"description": "No active code, expired code or incorrect code."},
               429: {"description": "Verification attempt limit or temporary lockout."}},
)
def confirm_verification_code(
    payload: VerifyConfirmRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> VerifyConfirmResponse:
    """Confirm an optional local onboarding OTP (signed-in user).

    Already-verified accounts return already_verified with 200. Otherwise validates
    the submitted code: 400 for missing/expired/incorrect codes, 429 after five
    failed attempts or during lockout. Successful verification clears the code.
    This is separate from Supabase Auth's mandatory verified-email check.
    """
    if user.onboarding_email_verified_at is not None:
        return VerifyConfirmResponse(
            status="already_verified",
            message="Email address is already verified.",
            user=UserResponse.model_validate(user),
        )

    now = datetime.now(timezone.utc)

    if user.verification_locked_until is not None:
        locked_until = user.verification_locked_until
        if locked_until.tzinfo is None:
            locked_until = locked_until.replace(tzinfo=timezone.utc)
        if now < locked_until:
            remaining_lock = int((locked_until - now).total_seconds())
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Too many failed attempts. Verification locked for {remaining_lock} seconds.",
            )
        else:
            user.verification_locked_until = None
            user.verification_attempts = 0

    if not user.verification_code_hash or user.verification_expires_at is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No active verification code found. Please request a new code.",
        )

    expires_at = user.verification_expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)

    if now > expires_at:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification code has expired. Please request a new code.",
        )

    submitted_hash = hashlib.sha256(payload.code.strip().encode("utf-8")).hexdigest()
    if hmac.compare_digest(submitted_hash, user.verification_code_hash):
        user.onboarding_email_verified_at = now
        user.verification_code_hash = None
        user.verification_expires_at = None
        user.verification_attempts = 0
        user.verification_locked_until = None
        db.commit()
        db.refresh(user)
        return VerifyConfirmResponse(
            status="verified",
            message="Email successfully verified.",
            user=UserResponse.model_validate(user),
        )

    user.verification_attempts += 1
    if user.verification_attempts >= 5:
        user.verification_locked_until = now + timedelta(seconds=60)
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed attempts. Verification locked for 60 seconds.",
        )

    db.commit()
    remaining = 5 - user.verification_attempts
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=f"Invalid verification code. {remaining} attempt{'s' if remaining != 1 else ''} remaining.",
    )


class EvaluatorSummary(BaseModel):
    """Summary of a linked evaluator account."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    display_name: str
    first_name: str = ""
    last_name: str = ""
    email: str
    is_active: bool = True
    granted_at: datetime | None = None


class AccountResponse(BaseModel):
    """Representation of an account for Superadmin management."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    display_name: str
    first_name: str = ""
    last_name: str = ""
    organization: str = ""
    phone: str = ""
    avatar_url: str | None = None
    role: str
    is_active: bool
    phone_e164: str | None = None
    phone_verified: bool = False
    email_verified: bool = False
    granted_serial_count: int = 0
    evaluator_grant_count: int = 0
    serial_numbers: list[str] = Field(default_factory=list)
    evaluators: list[EvaluatorSummary] = Field(default_factory=list)
    created_at: datetime | None = None


class AccountUpdateRequest(BaseModel):
    """Payload for Superadmin to update user role, name, and email."""

    first_name: str = Field(min_length=1, max_length=80)
    last_name: str = Field(default="", max_length=80)
    email: str = Field(min_length=3, max_length=320)
    role: str = Field(pattern="^(superadmin|admin|operator|evaluator|pending)$")
    organization: str = Field(default="", max_length=160)
    phone: str = Field(default="", max_length=40)


class DeviceGrantRequest(BaseModel):
    """Payload for Superadmin to grant/assign a device serial ID to an operator."""

    operator_id: int
    serial_number: str = Field(min_length=1, max_length=64)
    name: str = Field(default="Chamber Controller", min_length=1, max_length=120)


class DeviceGrantResponse(BaseModel):
    """Response after granting or querying a device serial."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    owner_id: int
    name: str
    serial_number: str
    status: str
    granted_by: int | None = None
    granted_at: datetime | None = None
    created_at: datetime | None = None


class AssignEvaluatorRequest(BaseModel):
    """Payload to assign or reassign an evaluator to an operator."""

    evaluator_id: int
    operator_id: int


class UpdateEvaluatorRequest(BaseModel):
    """Payload for an operator to update their linked evaluator's details."""

    first_name: str = Field(min_length=1, max_length=80)
    last_name: str = Field(default="", max_length=80)
    email: str = Field(min_length=3, max_length=320)


class CreateAccessRequest(BaseModel):
    """Payload for a pending user to request access to an operator."""

    operator_email: str = Field(min_length=3, max_length=320)


class AccessRequestResponse(BaseModel):
    """Response representing an access request."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    evaluator_id: int
    operator_id: int
    status: str
    evaluator_name: str | None = None
    evaluator_email: str | None = None
    created_at: datetime | None = None
    decided_at: datetime | None = None


class AccountDeleteResponse(BaseModel):
    success: bool
    deleted_id: int


class AssignmentResponse(BaseModel):
    success: bool
    evaluator_id: int
    operator_id: int


class ApprovalResponse(BaseModel):
    success: bool
    status: str
    evaluator_id: int


class DeclineResponse(BaseModel):
    success: bool
    status: str


@app.get(
    "/api/v1/superadmin/accounts",
    response_model=list[AccountResponse],
    tags=["superadmin"],
)
@app.get(
    "/superadmin/accounts",
    response_model=list[AccountResponse],
    include_in_schema=False,
)
def list_accounts(
    _admin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
) -> list[AccountResponse]:
    """List fleet accounts and their grants (superadmin/admin only).

    Includes pending users, assigned serials and linked evaluator summaries.
    Returns personal account information; ordinary operators/evaluators receive
    403. Uses batched SQL hydration to avoid N+1 queries and orders by account
    ID ascending. For offset-paginated filtered queries use GET /api/v1/admin/accounts.
    """
    users = db.scalars(select(User).order_by(User.id.asc())).all()
    return [AccountResponse(**row) for row in hydrate_accounts_batched(db, users)]


@app.patch(
    "/api/v1/superadmin/accounts/{user_id}",
    response_model=AccountResponse,
    tags=["superadmin"],
    responses={400: {"description": "Cannot demote the last active superadmin."},
               404: {"description": "Target account does not exist."}},
)
@app.patch(
    "/superadmin/accounts/{user_id}",
    response_model=AccountResponse,
    include_in_schema=False,
)
async def update_account(
    user_id: int,
    payload: AccountUpdateRequest,
    admin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
) -> AccountResponse:
    """Edit an account's profile and application role (superadmin/admin only).

    Saves the supplied account details, synchronizes evaluator email grants and
    records an audit entry. Missing target returns 404, invalid changes return
    400/422, and the last active superadmin cannot be demoted (400). Supabase
    Auth email synchronization requires the optional server-only service-role
    credential; a successful local edit does not prove that optional sync worked.
    This changes real account access; never use it for connection testing.
    """
    target = db.scalar(select(User).where(User.id == user_id))
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="User account not found"
        )

    if not is_admin_record(admin) and target.id == admin.id and target.role != payload.role:
        raise HTTPException(400, "Cannot demote the last superadmin or change your own role")
    if target.role != payload.role:
        raise HTTPException(409, "Use the reviewed account workflow to change roles")
    new_email = payload.email.lower().strip()
    target.first_name = payload.first_name.strip()
    target.last_name = payload.last_name.strip()
    target.display_name = f"{target.first_name} {target.last_name}".strip()
    target.email = new_email
    target.role = payload.role
    target.organization = payload.organization.strip()
    target.phone = payload.phone.strip()

    # Keep evaluator_access synced if this user is linked as an evaluator
    db.execute(
        update(EvaluatorAccess)
        .where(EvaluatorAccess.evaluator_id == target.id)
        .values(evaluator_email=new_email)
    )

    audit = ActivityLog(
        owner_id=target.id,
        action="superadmin_account_update",
        resource=f"users:{target.id}:{payload.role}",
        **audit_actor_kwargs(admin),
    )
    db.add(audit)
    db.commit()
    db.refresh(target)

    # Sync Supabase Auth admin API if service role key is present
    await sync_supabase_user_email(target.google_subject, new_email)

    devices = db.scalars(select(Device).where(Device.owner_id == target.id)).all()
    serial_numbers = [d.serial_number for d in devices]
    grants = db.scalars(select(EvaluatorAccess).where(EvaluatorAccess.owner_id == target.id)).all()

    return AccountResponse(
        id=target.id,
        email=target.email,
        display_name=target.display_name,
        first_name=target.first_name,
        last_name=target.last_name,
        organization=target.organization,
        phone=target.phone,
        avatar_url=target.avatar_url,
        role=target.role,
        is_active=target.is_active,
        phone_e164=target.phone_e164,
        phone_verified=bool(target.phone_verified_at),
        email_verified=bool(target.onboarding_email_verified_at),
        granted_serial_count=len(serial_numbers),
        evaluator_grant_count=len(grants),
        serial_numbers=serial_numbers,
        evaluators=[],
        created_at=target.created_at,
    )


@app.delete(
    "/api/v1/superadmin/accounts/{user_id}",
    tags=["superadmin"],
    response_model=AccountDeleteResponse,
    responses={400: {"description": "Cannot delete yourself or the last active superadmin."},
               404: {"description": "Target account does not exist."},
               409: {"description": "Account owns chamber, batch or linked records; preserve its history."}},
)
@app.delete(
    "/superadmin/accounts/{user_id}",
    include_in_schema=False,
)
def delete_account(
    user_id: int,
    admin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
) -> dict[str, bool | int]:
    """Permanently delete an eligible account (superadmin/admin only).

    DESTRUCTIVE: removes the local account and related access associations and
    writes an audit record. Cannot delete yourself or the last active superadmin
    (400); accounts with chamber, batch or linked production history return 409;
    missing account returns 404. Does not delete a Supabase Auth identity here.
    Never use this endpoint as an uptime or connection test.
    """
    target = db.scalar(select(User).where(User.id == user_id))
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="User not found"
        )
    if not is_admin_record(admin) and target.id == admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete your own active superadmin account",
        )
    if target.role in ("superadmin", "admin"):
        remaining_superadmins = db.scalar(
            select(func.count(User.id)).where(
                User.role.in_(("superadmin", "admin")),
                User.is_active.is_(True),
                User.id != target.id,
            )
        )
        if not remaining_superadmins or remaining_superadmins <= 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot delete the last active superadmin",
            )

    if db.scalar(select(Device.id).where(Device.owner_id == target.id).limit(1)) or db.scalar(
        select(Batch.id).where(Batch.owner_id == target.id).limit(1)
    ):
        raise HTTPException(status_code=409, detail="This account owns chamber or batch records and cannot be deleted. Preserve its production history.")

    # Clear associated evaluator_access
    db.execute(
        delete(EvaluatorAccess).where(
            (EvaluatorAccess.owner_id == target.id)
            | (EvaluatorAccess.evaluator_id == target.id)
        )
    )

    # Clear associated access_requests
    db.execute(
        delete(AccessRequest).where(
            (AccessRequest.operator_id == target.id)
            | (AccessRequest.evaluator_id == target.id)
        )
    )

    # Audit log
    audit = ActivityLog(
        owner_id=None if is_admin_record(admin) else admin.id,
        action="superadmin_account_delete",
        resource=f"users:{target.id}:{target.role}:{target.email}",
        **audit_actor_kwargs(admin),
    )
    db.add(audit)

    # Delete target user
    db.delete(target)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="This account has linked records and cannot be deleted. Preserve its history and access records.") from error

    return {"success": True, "deleted_id": user_id}


@app.post(
    "/api/v1/superadmin/device-grants",
    response_model=DeviceGrantResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["superadmin"],
    responses={400: {"description": "Target account is not an active operational role."},
               404: {"description": "Operator account not found."},
               409: {"description": "Device telemetry history prevents ownership transfer."}},
)
@app.post(
    "/superadmin/device-grants",
    response_model=DeviceGrantResponse,
    status_code=status.HTTP_201_CREATED,
    include_in_schema=False,
)
def grant_device_serial(
    payload: DeviceGrantRequest,
    admin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
) -> DeviceGrantResponse:
    """Assign a chamber serial to an operator (superadmin/admin only).

    Creates or updates a serial grant and audit entry. The target must be an
    active operator/admin. Transfer clears connection state and returns the
    device to pending; a device with telemetry history cannot transfer (409).
    A grant alone does not connect an ESP32: follow devices/connect or nearby
    and then check devices/live for fresh packets.
    """
    operator = db.scalar(select(User).where(User.id == payload.operator_id))
    if operator is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Operator not found"
        )
    if operator.role not in ("operator", "admin", "superadmin") or not operator.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Target account must be an active operator or admin",
        )

    clean_serial = payload.serial_number.strip().upper()
    if not clean_serial:
        raise HTTPException(422, "Device serial number cannot be blank")
    clean_name = payload.name.strip() or f"Chamber Controller {clean_serial}"
    now = datetime.now(timezone.utc)

    device = db.scalar(select(Device).where(Device.serial_number == clean_serial))
    grant_cols = grant_actor_kwargs(admin)
    if device is None:
        device = Device(
            owner_id=operator.id,
            serial_number=clean_serial,
            name=clean_name,
            status="pending",
            granted_at=now,
            **grant_cols,
        )
        db.add(device)
    else:
        if device.owner_id != operator.id:
            if db.scalar(select(func.count()).select_from(TelemetryReading).where(
                TelemetryReading.device_id == device.id
            )):
                raise HTTPException(409, "A device with telemetry history cannot be transferred. Keep its recorded ownership.")
            device.mqtt_topic_prefix = None
            device.last_seen_at = None
            device.connection_requested_at = None
            device.status = "pending"
        device.owner_id = operator.id
        device.name = clean_name
        device.granted_by = grant_cols["granted_by"]
        device.granted_by_admin_id = grant_cols["granted_by_admin_id"]
        device.granted_at = now

    audit = ActivityLog(
        owner_id=operator.id,
        action="grant_serial_id",
        resource=f"devices:{clean_serial}->user:{operator.id}",
        **audit_actor_kwargs(admin),
    )
    db.add(audit)
    db.commit()
    db.refresh(device)
    return DeviceGrantResponse.model_validate(device)


@app.post(
    "/api/v1/superadmin/assign-evaluator",
    tags=["superadmin"],
    response_model=AssignmentResponse,
    responses={404: {"description": "Operator/evaluator not found, or target has no operational role."}},
)
@app.post(
    "/superadmin/assign-evaluator",
    tags=["superadmin"],
    include_in_schema=False,
)
def assign_evaluator(
    payload: AssignEvaluatorRequest,
    admin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
) -> dict:
    """Assign/reassign an evaluator through the account API (superadmin/admin only).

    Grants an approved evaluator access to an active grower,
    recording the administrative action. Both IDs must identify existing users;
    the target operator must have an operational role or the request returns 404.
    This grants access to saved operator records; it does not connect hardware.
    """
    operator = db.scalar(select(User).where(User.id == payload.operator_id))
    if operator is None or operator.role != "operator" or not operator.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Operator not found"
        )
    evaluator = db.scalar(select(User).where(User.id == payload.evaluator_id))
    if evaluator is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Evaluator not found"
        )

    if evaluator.role != "evaluator" or not evaluator.is_active:
        raise HTTPException(422, "Choose an active, approved evaluator")
    now = datetime.now(timezone.utc)

    grant = db.scalar(select(EvaluatorAccess).where(
        EvaluatorAccess.owner_id == operator.id,
        or_(EvaluatorAccess.evaluator_id == evaluator.id,
            func.lower(EvaluatorAccess.evaluator_email) == evaluator.email.lower()),
    ))
    grant_cols = grant_actor_kwargs(admin)
    if grant is None:
        grant = EvaluatorAccess(
            owner_id=operator.id,
            evaluator_id=evaluator.id,
            evaluator_email=evaluator.email,
            granted_at=now,
            **grant_cols,
        )
        db.add(grant)
    else:
        grant.evaluator_id = evaluator.id
        grant.evaluator_email = evaluator.email
        grant.granted_by = grant_cols["granted_by"]
        grant.granted_by_admin_id = grant_cols["granted_by_admin_id"]
        grant.granted_at = now

    audit = ActivityLog(
        owner_id=operator.id,
        action="superadmin_assign_evaluator",
        resource=f"evaluator:{evaluator.id}->operator:{operator.id}",
        **audit_actor_kwargs(admin),
    )
    db.add(audit)
    db.commit()
    return {"success": True, "evaluator_id": evaluator.id, "operator_id": operator.id}


@app.get(
    "/api/v1/operator/evaluators",
    response_model=list[EvaluatorSummary],
    tags=["operator"],
)
@app.get(
    "/operator/evaluators",
    response_model=list[EvaluatorSummary],
    include_in_schema=False,
)
def list_operator_evaluators(
    operator: User = Depends(require_operator),
    db: Session = Depends(get_db),
) -> list[EvaluatorSummary]:
    """List linked evaluators (operator/admin/superadmin).

    All permitted roles see evaluator grants owned by their own account.
    Returns summaries for linked accounts that exist; ordering is not guaranteed.
    An empty 200 is valid, not an API connection failure.
    """
    grants = db.scalars(select(EvaluatorAccess).where(EvaluatorAccess.owner_id == operator.id)).all()
    evaluators: list[EvaluatorSummary] = []
    for g in grants:
        eval_user = None
        if g.evaluator_id:
            eval_user = db.scalar(select(User).where(User.id == g.evaluator_id))
        if eval_user is None and g.evaluator_email:
            eval_user = db.scalar(select(User).where(func.lower(User.email) == g.evaluator_email.lower().strip()))
        if eval_user:
            evaluators.append(
                EvaluatorSummary(
                    id=eval_user.id,
                    display_name=eval_user.display_name or f"{eval_user.first_name} {eval_user.last_name}".strip() or eval_user.email,
                    first_name=eval_user.first_name,
                    last_name=eval_user.last_name,
                    email=eval_user.email,
                    is_active=eval_user.is_active,
                    granted_at=g.granted_at or g.created_at,
                )
            )
    return evaluators


@app.patch(
    "/api/v1/operator/evaluators/{evaluator_id}",
    response_model=EvaluatorSummary,
    tags=["operator"],
    responses={404: {"description": "Evaluator account not found."}},
)
@app.patch(
    "/operator/evaluators/{evaluator_id}",
    response_model=EvaluatorSummary,
    include_in_schema=False,
)
async def update_operator_evaluator(
    evaluator_id: int,
    payload: UpdateEvaluatorRequest,
    operator: User = Depends(require_operator),
    db: Session = Depends(get_db),
) -> EvaluatorSummary:
    """Retired. A grant permits reading a grower's shared records only.

    This compatibility endpoint denies changes to another person's name or
    email. An evaluator uses their own profile to manage their identity.
    """
    raise HTTPException(403, "Only the account holder may change these details")


@app.get(
    "/api/v1/operator/access-requests",
    response_model=list[AccessRequestResponse],
    tags=["operator"],
)
@app.get(
    "/operator/access-requests",
    response_model=list[AccessRequestResponse],
    include_in_schema=False,
)
def list_operator_access_requests(
    operator: User = Depends(require_operator),
    db: Session = Depends(get_db),
) -> list[AccessRequestResponse]:
    """List incoming access requests (operator/admin/superadmin).

    All permitted roles see pending requests directed to their own account.
    Includes requester summaries, ordered newest first.
    Empty results are valid. No request is approved by reading this list.
    """
    requests = db.scalars(
        select(AccessRequest)
        .where(
            AccessRequest.operator_id == operator.id,
            AccessRequest.status == "pending",
        )
        .order_by(AccessRequest.created_at.desc())
    ).all()

    items: list[AccessRequestResponse] = []
    for r in requests:
        eval_user = db.scalar(select(User).where(User.id == r.evaluator_id))
        items.append(
            AccessRequestResponse(
                id=r.id,
                evaluator_id=r.evaluator_id,
                operator_id=r.operator_id,
                status=r.status,
                evaluator_name=eval_user.display_name if eval_user else None,
                evaluator_email=eval_user.email if eval_user else None,
                created_at=r.created_at,
                decided_at=r.decided_at,
            )
        )
    return items


@app.post(
    "/api/v1/operator/access-requests/{request_id}/approve",
    tags=["operator"],
    response_model=ApprovalResponse,
    responses={404: {"description": "Access request or requester account not found."}},
)
@app.post(
    "/operator/access-requests/{request_id}/approve",
    tags=["operator"],
    include_in_schema=False,
)
def approve_access_request(
    request_id: int,
    operator: User = Depends(require_operator),
    db: Session = Depends(get_db),
) -> dict:
    """Approve an access request and grant evaluator access (operator/admin/superadmin).

    Ordinary operators may approve only requests directed to them; otherwise 403.
    Missing request/requester returns 404. Requires an already approved evaluator.
    Persists approval, creates or updates the operator grant and writes audit
    history. This is an access-changing operation, not a read-only check.
    """
    req = db.scalar(select(AccessRequest).where(AccessRequest.id == request_id).with_for_update())
    if req is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Request not found")
    if req.operator_id != operator.id and operator.role not in ("superadmin", "admin"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized")

    eval_user = db.scalar(select(User).where(User.id == req.evaluator_id))
    if eval_user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Requester not found")

    now = datetime.now(timezone.utc)
    if req.status != "pending" or eval_user.role != "evaluator" or not eval_user.is_active:
        raise HTTPException(409, "Only an open request from an approved evaluator can be granted")
    req.status = "approved"
    req.decided_at = now


    grant = db.scalar(select(EvaluatorAccess).where(
        EvaluatorAccess.owner_id == req.operator_id,
        or_(EvaluatorAccess.evaluator_id == eval_user.id,
            func.lower(EvaluatorAccess.evaluator_email) == eval_user.email.lower()),
    ))
    if grant is None:
        grant = EvaluatorAccess(
            owner_id=req.operator_id,
            evaluator_id=eval_user.id,
            evaluator_email=eval_user.email,
            granted_by=operator.id,
            granted_at=now,
        )
        db.add(grant)
    else:
        grant.evaluator_id = eval_user.id
        grant.evaluator_email = eval_user.email
        grant.granted_by = operator.id
        grant.granted_at = now

    audit = ActivityLog(
        owner_id=req.operator_id,
        actor_id=operator.id,
        action="approve_access_request",
        resource=f"access_requests:{req.id}->evaluator:{eval_user.id}",
    )
    db.add(audit)
    db.commit()
    return {"success": True, "status": "approved", "evaluator_id": eval_user.id}


@app.post(
    "/api/v1/operator/access-requests/{request_id}/decline",
    tags=["operator"],
    response_model=DeclineResponse,
    responses={404: {"description": "Access request not found."}},
)
@app.post(
    "/operator/access-requests/{request_id}/decline",
    tags=["operator"],
    include_in_schema=False,
)
def decline_access_request(
    request_id: int,
    operator: User = Depends(require_operator),
    db: Session = Depends(get_db),
) -> dict:
    """Decline an access request (operator/admin/superadmin).

    Ordinary operators may decline only requests directed to them (403 otherwise);
    missing request returns 404. Saves declined status/decision time and an audit
    entry. This does not revoke a previously created evaluator grant.
    """
    req = db.scalar(select(AccessRequest).where(AccessRequest.id == request_id).with_for_update())
    if req is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Request not found")
    if req.operator_id != operator.id and operator.role not in ("superadmin", "admin"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized")

    req.status = "declined"
    req.decided_at = datetime.now(timezone.utc)

    audit = ActivityLog(
        owner_id=req.operator_id,
        actor_id=operator.id,
        action="decline_access_request",
        resource=f"access_requests:{req.id}->evaluator:{req.evaluator_id}",
    )
    db.add(audit)
    db.commit()
    return {"success": True, "status": "declined"}


@app.post(
    "/api/v1/access-requests",
    response_model=AccessRequestResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["access"],
    responses={404: {"description": "No active operator/admin matches the provided email."}},
)
@app.post(
    "/access-requests",
    response_model=AccessRequestResponse,
    status_code=status.HTTP_201_CREATED,
    include_in_schema=False,
)
def create_access_request(
    payload: CreateAccessRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AccessRequestResponse:
    """Request access to an operator workspace (active signed-in user).

    Intended for pending/unassigned users. The current handler permits any active
    authenticated account to submit a request. Looks up an active operational
    account by email (404 if absent), declines this caller's earlier pending
    requests, creates a new pending request and audit entry, and returns 201.
    Does not grant access or promote the caller until the operator approves it.
    """
    clean_operator_email = payload.operator_email.lower().strip()
    operator = db.scalar(
        select(User).where(
            func.lower(User.email) == clean_operator_email,
            User.role.in_(["operator", "admin", "superadmin"]),
            User.is_active.is_(True),
        )
    )
    if operator is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No active operator found with email {payload.operator_email}",
        )

    # Cancel previous pending requests from this user
    prior_pending = db.scalars(
        select(AccessRequest).where(
            AccessRequest.evaluator_id == user.id,
            AccessRequest.status == "pending",
        )
    ).all()
    now = datetime.now(timezone.utc)
    for p in prior_pending:
        p.status = "declined"
        p.decided_at = now

    req = AccessRequest(
        evaluator_id=user.id,
        operator_id=operator.id,
        status="pending",
        created_at=now,
    )
    db.add(req)
    db.flush()

    audit = ActivityLog(
        owner_id=operator.id,
        actor_id=user.id,
        action="request_operator_access",
        resource=f"access_requests:{req.id}->operator:{operator.id}",
    )
    db.add(audit)
    db.commit()
    db.refresh(req)

    return AccessRequestResponse(
        id=req.id,
        evaluator_id=req.evaluator_id,
        operator_id=req.operator_id,
        status=req.status,
        evaluator_name=user.display_name,
        evaluator_email=user.email,
        created_at=req.created_at,
        decided_at=req.decided_at,
    )


install_openapi_docs(app)
install_docs_portal(app)


