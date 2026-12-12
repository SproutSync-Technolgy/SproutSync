"""Application roles are capabilities, not a privilege inheritance chain."""

from fastapi import Depends, HTTPException

from app.auth import get_current_user
from app.models import User

PERMISSIONS: dict[str, frozenset[str]] = {
    "admin": frozenset({
        "directory.read", "workspace.read", "accounts.manage", "devices.manage",
        "roles.assign", "audit.read", "listings.moderate",
    }),
    "operator": frozenset({
        "directory.read", "workspace.read", "batches.manage", "irrigation.control",
        "alerts.manage", "maintenance.record", "evaluators.grant", "listings.manage",
    }),
    "evaluator": frozenset({"directory.read", "workspace.read", "evaluations.submit"}),
    "guest": frozenset({"directory.read"}),
    "pending": frozenset({"directory.read"}),
}


def canonical_role(role: str) -> str | None:
    if role == "superadmin":
        return "admin"
    return role if role in PERMISSIONS else None


def allowed(user: User, permission: str) -> bool:
    role = canonical_role(user.role)
    return bool(user.is_active and role and permission in PERMISSIONS[role])


def require_permission(permission: str):
    def authorized(user: User = Depends(get_current_user)) -> User:
        if not allowed(user, permission):
            raise HTTPException(403, "Your role does not permit this action")
        return user
    return authorized
