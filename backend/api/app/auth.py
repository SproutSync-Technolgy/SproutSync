import base64
import json
from datetime import datetime, timezone
from typing import Annotated

import httpx
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db
from app.models import Admin, User

Principal = User | Admin

bearer_scheme = HTTPBearer(
    auto_error=False,
    scheme_name="SupabaseSession",
    description="Paste your signed-in Supabase session access token only, without the Bearer prefix. Public client keys, service-role keys and MQTT passwords are not session tokens.",
)


def is_admin_record(principal: Principal) -> bool:
    """Return True when the authenticated principal comes from public.admins."""
    return isinstance(principal, Admin)


def audit_actor_kwargs(principal: Principal) -> dict[str, int | None]:
    """Return strictly typed actor columns for ActivityLog or StoreModeration."""
    if isinstance(principal, Admin):
        return {"actor_id": None, "actor_admin_id": principal.id}
    return {"actor_id": principal.id, "actor_admin_id": None}


def grant_actor_kwargs(principal: Principal) -> dict[str, int | None]:
    """Return strictly typed granter columns for Device or EvaluatorAccess."""
    if isinstance(principal, Admin):
        return {"granted_by": None, "granted_by_admin_id": principal.id}
    return {"granted_by": principal.id, "granted_by_admin_id": None}


def extract_jwt_claims(verified_token: str) -> dict | None:
    """Decode claims from a Supabase-verified JWT bearer token."""
    try:
        _, payload, _ = verified_token.split(".")
        claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        return claims if isinstance(claims, dict) else None
    except (ValueError, TypeError):
        return None


def has_verified_mfa_factor(profile: dict) -> bool:
    return any(f.get("status") == "verified" for f in profile.get("factors") or [])


def check_enrolled_factors(profile: dict, verified_token: str) -> None:
    """Check assurance for regular users who have voluntarily enrolled MFA."""
    if not has_verified_mfa_factor(profile):
        return
    claims = extract_jwt_claims(verified_token)
    if claims and claims.get("sub") == profile["id"] and claims.get("aal") == "aal2":
        return
    raise HTTPException(403, "Verify your authenticator code before opening the workspace")


def check_admin_assurance(profile: dict, verified_token: str) -> None:
    """Enforce mandatory TOTP aal2 for every administrator, even if unenrolled."""
    if not has_verified_mfa_factor(profile):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Enroll your authenticator app before opening the admin console",
        )
    claims = extract_jwt_claims(verified_token)
    if claims and claims.get("sub") == profile["id"] and claims.get("aal") == "aal2":
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Verify your authenticator code before opening the admin console",
    )


def extract_auth_providers(profile: dict) -> list[str]:
    """Return normalized authentication providers linked to the Supabase identity."""
    app_metadata = profile.get("app_metadata") or {}
    raw_providers = app_metadata.get("providers") or []
    providers: list[str] = []
    for item in raw_providers:
        if isinstance(item, str) and item.strip():
            norm = item.strip().lower()
            if norm not in providers:
                providers.append(norm)
    single = app_metadata.get("provider")
    if isinstance(single, str) and single.strip():
        norm = single.strip().lower()
        if norm not in providers:
            providers.append(norm)
    for identity in profile.get("identities") or []:
        prov = identity.get("provider") if isinstance(identity, dict) else None
        if isinstance(prov, str) and prov.strip():
            norm = prov.strip().lower()
            if norm not in providers:
                providers.append(norm)
    return providers


def attach_auth_context(principal: Principal, profile: dict, verified_token: str) -> Principal:
    """Attach verified Supabase session metadata onto the ORM principal in memory."""
    providers = extract_auth_providers(profile)
    claims = extract_jwt_claims(verified_token) or {}
    principal._auth_providers = providers  # type: ignore[attr-defined]
    principal._auth_has_password = "email" in providers  # type: ignore[attr-defined]
    principal._auth_aal = str(claims.get("aal") or "aal1")  # type: ignore[attr-defined]
    principal._auth_mfa_enrolled = has_verified_mfa_factor(profile)  # type: ignore[attr-defined]
    return principal


async def _fetch_supabase_profile(
    credentials: HTTPAuthorizationCredentials | None,
) -> tuple[dict, str]:
    """Verify a Supabase bearer token against /auth/v1/user."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required"
        )
    if not settings.supabase_url or not settings.supabase_anon_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Auth is not configured",
        )

    try:
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.get(
                f"{settings.supabase_url.rstrip('/')}/auth/v1/user",
                headers={
                    "apikey": settings.supabase_anon_key,
                    "Authorization": f"Bearer {credentials.credentials}",
                },
            )
        # Auth can reject a revoked or invalid session with either status.
        # Retrying a rejected bearer as a service outage leaves the app stuck.
        if response.status_code in (401, 403):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session expired or invalid",
            )
        response.raise_for_status()
        profile = response.json()
    except HTTPException:
        raise
    except httpx.HTTPError as auth_error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to verify Supabase session",
        ) from auth_error

    subject = profile.get("id")
    email = profile.get("email")
    if not subject or not email:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Supabase profile is incomplete",
        )
    return profile, credentials.credentials


async def get_mobile_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    db: Session = Depends(get_db),
) -> User:
    """Resolve an existing staff identity without provisioning or linking accounts."""
    from app.permissions import canonical_role

    def deny(code, message):
        raise HTTPException(403, {"code": code, "detail": message})

    profile, token = await _fetch_supabase_profile(credentials)
    subject = str(profile["id"])
    email = profile["email"].strip().lower()
    if db.scalar(select(Admin.id).where(Admin.auth_user_id == subject)) is not None:
        deny("ADMIN_WEB_ONLY", "Use the web admin console with your six-digit code.")
    user = db.scalar(select(User).where(User.google_subject == subject))
    if not user:
        if db.scalar(select(User.id).where(User.email == email)) is not None:
            deny("IDENTITY_MISMATCH", "This sign-in method does not match your account.")
        deny("ACCOUNT_NOT_FOUND", "Use an existing staff account approved on the web portal.")
    if user.email.lower() != email or not profile.get("email_confirmed_at"):
        deny("IDENTITY_MISMATCH", "Verify your original email or contact your administrator.")
    if not user.is_active:
        deny("ACCOUNT_INACTIVE", "This account is inactive. Contact your administrator.")
    role = canonical_role(user.role)
    if role == "admin":
        deny("ADMIN_WEB_ONLY", "Use the web admin console with your six-digit code.")
    if role == "pending":
        deny("ACCOUNT_PENDING_APPROVAL", "Your application is awaiting administrator approval.")
    if role not in ("operator", "evaluator"):
        deny("ROLE_UNSUPPORTED_ON_MOBILE", "Use an approved grower or quality checker account.")
    return attach_auth_context(user, profile, token)


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    db: Session = Depends(get_db),
) -> Principal:
    """Verify a Supabase access token and resolve either public.admins or public.users."""
    profile, raw_token = await _fetch_supabase_profile(credentials)
    subject = str(profile["id"])
    email = str(profile["email"])
    if not profile.get("email_confirmed_at"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Verify your email before continuing",
        )

    now_utc = datetime.now(timezone.utc)

    # Dedicated administrator boundary: resolve strictly from public.admins first.
    admin = db.scalar(select(Admin).where(Admin.auth_user_id == subject))
    if admin is not None:
        if not admin.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN, detail="Administrator account is inactive"
            )
        check_admin_assurance(profile, raw_token)
        if admin.mfa_enrolled_at is None:
            admin.mfa_enrolled_at = now_utc
            db.commit()
            db.refresh(admin)
        return attach_auth_context(admin, profile, raw_token)

    # Growers and Evaluators do not use TOTP authenticator apps (Admin-only MFA policy).
    metadata = profile.get("user_metadata") or {}
    providers = extract_auth_providers(profile)
    is_google = "google" in providers

    display_name = (
        metadata.get("full_name") or metadata.get("name") or email.split("@")[0]
    )
    normalized_email = email.lower().strip()
    # A verified email is not authority to take over an existing subject.
    user = db.scalar(select(User).where(User.google_subject == subject))
    if user is None:
        user = db.scalar(select(User).where(User.email == normalized_email))
        if user is not None:
            raise HTTPException(403, "Account identity mismatch. Contact support.")

    if user is None:
        user = User(
            google_subject=subject,
            email=normalized_email,
            display_name=display_name,
            avatar_url=metadata.get("avatar_url") or metadata.get("picture"),
            role="pending",
            registration_provider="google" if is_google else "email",
            onboarding_email_verified_at=now_utc if is_google else None,
        )
        db.add(user)
    else:
        # Never overwrite user.email or user.display_name after link!
        if is_google and not user.registration_provider:
            user.registration_provider = "google"
        if user.onboarding_email_verified_at is None and (is_google or user.phone_verified_at is None):
            user.onboarding_email_verified_at = now_utc

        if (metadata.get("avatar_url") or metadata.get("picture")) and not user.avatar_url:
            user.avatar_url = metadata.get("avatar_url") or metadata.get("picture")
    db.commit()
    db.refresh(user)
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="User account is inactive"
        )
    return attach_auth_context(user, profile, raw_token)


async def get_admin_bootstrap(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    db: Session = Depends(get_db),
) -> Admin:
    """Authenticate an administrator for /api/v1/admin/me even before aal2 MFA completion.

    Used strictly by the Admin Console bootstrap screen to determine whether to show
    mandatory TOTP enrollment (/setup-mfa) or the TOTP challenge. Never grant operational
    read/write access from this dependency.
    """
    profile, raw_token = await _fetch_supabase_profile(credentials)
    subject = str(profile["id"])
    admin = db.scalar(select(Admin).where(Admin.auth_user_id == subject))
    if admin is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator access required",
        )
    if not admin.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator account is inactive",
        )
    if has_verified_mfa_factor(profile) and admin.mfa_enrolled_at is None:
        admin.mfa_enrolled_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(admin)
    return attach_auth_context(admin, profile, raw_token)  # type: ignore[return-value]


def get_current_admin(principal: Principal = Depends(get_current_user)) -> Admin:
    """Require an active administrator strictly from public.admins with verified aal2."""
    if not isinstance(principal, Admin) or not principal.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator access required",
        )
    return principal


def supabase_admin_headers(content_type: bool = True) -> dict[str, str]:
    """Build headers for Supabase Auth Admin API (supports both sb_secret_* and legacy service_role JWT)."""
    key = settings.supabase_service_role_key.strip()
    headers: dict[str, str] = {"apikey": key}
    if content_type:
        headers["Content-Type"] = "application/json"
    if key and not key.startswith("sb_secret_"):
        headers["Authorization"] = f"Bearer {key}"
    return headers


async def sync_supabase_user_email(google_subject: str | None, new_email: str) -> bool:
    """Sync an email correction to Supabase Auth admin API if service-role key is configured."""
    if (
        not settings.supabase_url
        or not settings.supabase_service_role_key
        or not google_subject
    ):
        return False
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            res = await client.put(
                f"{settings.supabase_url.rstrip('/')}/auth/v1/admin/users/{google_subject}",
                headers=supabase_admin_headers(content_type=True),
                json={"email": new_email.lower().strip(), "email_confirm": True},
            )
            return res.is_success
    except Exception:
        return False


async def invite_supabase_admin(
    email: str,
    redirect_to: str,
    user_metadata: dict[str, str],
) -> dict:
    """Send a single-use Supabase Auth Admin invite link using the server service-role key."""
    if not settings.supabase_url or not settings.supabase_service_role_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase service-role key is not configured on the backend.",
        )
    try:
        async with httpx.AsyncClient(timeout=12) as client:
            response = await client.post(
                f"{settings.supabase_url.rstrip('/')}/auth/v1/invite",
                headers=supabase_admin_headers(content_type=True),
                json={
                    "email": email.lower().strip(),
                    "data": user_metadata,
                    "redirect_to": redirect_to,
                },
            )
        if response.status_code in (400, 422):
            body = response.json() if response.content else {}
            msg = body.get("msg") or body.get("message") or "Could not invite this email address."
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=msg)
        response.raise_for_status()
        payload = response.json()
        if not payload.get("id"):
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Supabase Auth invite did not return a user ID.",
            )
        return payload
    except HTTPException:
        raise
    except httpx.HTTPError as err:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to send administrator invite via Supabase Auth.",
        ) from err
