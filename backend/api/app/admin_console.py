"""Scalable Admin Console APIs: batched hydration, offset/cursor pagination, unified search, and bulk actions."""

from __future__ import annotations

import base64
import json
import math
import re
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.auth import Principal, audit_actor_kwargs, get_current_admin
from app.db import get_db
from app.models import ActivityLog, Admin, Alert, Device, EvaluatorAccess, User

router = APIRouter(tags=["superadmin"])

_TOKEN_RE = re.compile(
    r'(-?[a-z0-9]+):(?:"([^"]+)"|\'([^\']+)\'|(\S+))|(?:"([^"]+)")|(\S+)',
    re.IGNORECASE,
)
_KNOWN_TOKENS = {"role", "status", "serial", "paired", "action", "actor", "severity", "city"}
_ROLE_ALIASES = {
    "grower": "operator",
    "growers": "operator",
    "operator": "operator",
    "evaluator": "evaluator",
    "evaluators": "evaluator",
    "pending": "pending",
    "admin": "admin",
    "superadmin": "superadmin",
}


def parse_structured_query(raw: str) -> tuple[str, dict[str, list[str]], dict[str, list[str]]]:
    """Parse GitHub/Linear-style `key:value` and `-key:value` filter tokens plus free text."""
    include: dict[str, list[str]] = {}
    exclude: dict[str, list[str]] = {}
    free_parts: list[str] = []
    for match in _TOKEN_RE.finditer(raw or ""):
        raw_key = match.group(1)
        if raw_key:
            negated = raw_key.startswith("-")
            key = (raw_key[1:] if negated else raw_key).lower()
            val = (match.group(2) or match.group(3) or match.group(4) or "").strip().lower()
            if key in _KNOWN_TOKENS and val:
                if key == "role" and val in _ROLE_ALIASES:
                    val = _ROLE_ALIASES[val]
                elif key == "paired":
                    if val in {"yes", "true", "1"}:
                        val = "true"
                    elif val in {"no", "false", "0"}:
                        val = "false"
                bucket = exclude if negated else include
                bucket.setdefault(key, []).append(val)
                continue
            free_parts.append(match.group(0))
        else:
            part = (match.group(5) or match.group(6) or "").strip()
            if part:
                free_parts.append(part)
    return " ".join(free_parts).strip(), include, exclude


def encode_keyset_cursor(created_at: datetime, row_id: int) -> str:
    """Encode a deterministic `(created_at, id)` cursor as URL-safe base64."""
    ts = created_at.astimezone(timezone.utc).isoformat() if created_at.tzinfo else created_at.replace(tzinfo=timezone.utc).isoformat()
    payload = json.dumps({"created_at": ts, "id": int(row_id)}, separators=(",", ":")).encode("utf-8")
    return base64.urlsafe_b64encode(payload).decode("ascii")


def decode_keyset_cursor(cursor: str) -> tuple[datetime, int]:
    """Decode a base64 `(created_at, id)` cursor or raise HTTP 400."""
    try:
        raw = base64.urlsafe_b64decode(cursor.encode("ascii")).decode("utf-8")
        data = json.loads(raw)
        ts = datetime.fromisoformat(data["created_at"])
        row_id = int(data["id"])
        return ts, row_id
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid pagination cursor.",
        ) from exc


def hydrate_accounts_batched(db: Session, users: list[User]) -> list[dict[str, Any]]:
    """Hydrate User rows with devices and evaluator grants in O(1) batched SQL queries (zero N+1)."""
    if not users:
        return []

    user_ids = [u.id for u in users]
    devices = db.scalars(
        select(Device).where(Device.owner_id.in_(user_ids)).order_by(Device.id.asc())
    ).all()
    serials_by_owner: dict[int, list[str]] = {}
    for d in devices:
        serials_by_owner.setdefault(d.owner_id, []).append(d.serial_number)

    grants = db.scalars(
        select(EvaluatorAccess).where(EvaluatorAccess.owner_id.in_(user_ids)).order_by(EvaluatorAccess.id.asc())
    ).all()
    eval_ids = {g.evaluator_id for g in grants if g.evaluator_id is not None}
    eval_emails = {g.evaluator_email.lower().strip() for g in grants if g.evaluator_email}

    eval_users_by_id: dict[int, User] = {}
    eval_users_by_email: dict[str, User] = {}
    if eval_ids or eval_emails:
        conditions = []
        if eval_ids:
            conditions.append(User.id.in_(eval_ids))
        if eval_emails:
            conditions.append(func.lower(User.email).in_(eval_emails))
        for eu in db.scalars(select(User).where(or_(*conditions))).all():
            eval_users_by_id[eu.id] = eu
            eval_users_by_email[eu.email.lower().strip()] = eu

    evaluators_by_owner: dict[int, list[dict[str, Any]]] = {}
    for g in grants:
        eu = eval_users_by_id.get(g.evaluator_id) if g.evaluator_id else None
        if eu is None and g.evaluator_email:
            eu = eval_users_by_email.get(g.evaluator_email.lower().strip())
        if eu:
            evaluators_by_owner.setdefault(g.owner_id, []).append(
                {
                    "id": eu.id,
                    "display_name": eu.display_name or f"{eu.first_name} {eu.last_name}".strip() or eu.email,
                    "first_name": eu.first_name,
                    "last_name": eu.last_name,
                    "email": eu.email,
                    "is_active": eu.is_active,
                    "granted_at": g.granted_at or g.created_at,
                }
            )

    hydrated: list[dict[str, Any]] = []
    for u in users:
        serial_numbers = serials_by_owner.get(u.id, [])
        linked_evals = evaluators_by_owner.get(u.id, [])
        hydrated.append(
            {
                "id": u.id,
                "email": u.email,
                "display_name": u.display_name,
                "first_name": u.first_name,
                "last_name": u.last_name,
                "organization": u.organization,
                "phone": u.phone,
                "avatar_url": u.avatar_url,
                "role": u.role,
                "is_active": u.is_active,
                "phone_e164": u.phone_e164,
                "phone_verified": bool(u.phone_verified_at),
                "email_verified": bool(u.onboarding_email_verified_at),
                "granted_serial_count": len(serial_numbers),
                "evaluator_grant_count": len(linked_evals),
                "serial_numbers": serial_numbers,
                "evaluators": linked_evals,
                "created_at": u.created_at,
            }
        )
    return hydrated


class OffsetPaginationMeta(BaseModel):
    page: int
    limit: int
    total: int
    total_pages: int
    has_next: bool
    has_prev: bool


class CursorPaginationMeta(BaseModel):
    limit: int
    next_cursor: str | None = None
    has_more: bool


class PaginatedAccountsResponse(BaseModel):
    items: list[dict[str, Any]]
    pagination: OffsetPaginationMeta
    facets: dict[str, dict[str, int]]
    sort: str


class ChamberSummaryItem(BaseModel):
    id: int
    name: str
    serial_number: str
    status: str
    connection_state: str
    paired: bool
    owner_id: int
    owner_name: str
    owner_organization: str
    firmware_version: str | None = None
    open_alert_count: int = 0
    last_seen_at: datetime | None = None
    created_at: datetime | None = None


class PaginatedChambersResponse(BaseModel):
    items: list[ChamberSummaryItem]
    pagination: OffsetPaginationMeta
    facets: dict[str, int]
    sort: str


class AuditLogItem(BaseModel):
    id: int
    action: str
    resource: str
    owner_id: int | None = None
    actor_id: int | None = None
    actor_admin_id: int | None = None
    actor_name: str
    actor_role: str
    created_at: datetime


class CursorAuditResponse(BaseModel):
    items: list[AuditLogItem]
    pagination: CursorPaginationMeta


class UnifiedSearchHit(BaseModel):
    id: str
    kind: str
    title: str
    subtitle: str
    route: str


class UnifiedSearchResponse(BaseModel):
    query: str
    accounts: list[UnifiedSearchHit] = Field(default_factory=list)
    admins: list[UnifiedSearchHit] = Field(default_factory=list)
    chambers: list[UnifiedSearchHit] = Field(default_factory=list)
    audit: list[UnifiedSearchHit] = Field(default_factory=list)


class BulkAckAlertsRequest(BaseModel):
    alert_ids: list[int] = Field(min_length=1, max_length=100)


class BulkAckAlertsResponse(BaseModel):
    updated_count: int
    alert_ids: list[int]


def _classify_device_connection(device: Device, now: datetime) -> str:
    if device.status == "pending" and device.last_seen_at is None:
        return "unpaired"
    if device.last_seen_at is None:
        return "offline"
    seen = device.last_seen_at if device.last_seen_at.tzinfo else device.last_seen_at.replace(tzinfo=timezone.utc)
    age = now - seen
    if age <= timedelta(minutes=15):
        return "live"
    if age <= timedelta(hours=2):
        return "delayed"
    return "offline"


@router.get(
    "/api/v1/admin/accounts",
    response_model=PaginatedAccountsResponse,
)
def list_admin_accounts_paginated(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=25, ge=1, le=100),
    q: str = Query(default="", max_length=200),
    role: str | None = Query(default=None, max_length=32),
    status_filter: str | None = Query(default=None, alias="status", max_length=32),
    paired: bool | None = Query(default=None),
    sort: str = Query(default="id:asc", max_length=40),
    _admin: Principal = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> PaginatedAccountsResponse:
    """List fleet accounts with offset pagination, server-side search, keyword filters, and facets.

    Requires an active aal2 administrator session; growers and evaluators receive 403.
    Replaces unpaginated N+1 lookups with batched SQL hydration and deterministic
    ordering (`id` tie-breaker). Supports structured tokens inside `q` such as
    `role:grower`, `status:inactive`, `serial:ESP32`, `paired:yes`, and `-role:pending`.
    """
    free_text, inc, exc = parse_structured_query(q)

    filters = []
    effective_roles = list(inc.get("role", []))
    if role and role.lower() != "all":
        effective_roles.append(_ROLE_ALIASES.get(role.lower(), role.lower()))
    if effective_roles:
        filters.append(User.role.in_(effective_roles))
    if exc.get("role"):
        filters.append(~User.role.in_(exc["role"]))

    effective_statuses = list(inc.get("status", []))
    if status_filter and status_filter.lower() != "all":
        effective_statuses.append(status_filter.lower())
    for st in effective_statuses:
        if st == "active":
            filters.append(User.is_active.is_(True))
        elif st in {"inactive", "suspended", "deactivated", "archived"}:
            filters.append(User.is_active.is_(False))
        elif st == "pending":
            filters.append(User.role == "pending")
    for st in exc.get("status", []):
        if st == "active":
            filters.append(User.is_active.is_(False))
        elif st in {"inactive", "suspended", "deactivated", "archived"}:
            filters.append(User.is_active.is_(True))
        elif st == "pending":
            filters.append(User.role != "pending")

    serial_tokens = inc.get("serial", [])
    for ser in serial_tokens:
        subq = select(Device.owner_id).where(func.lower(Device.serial_number).contains(ser))
        filters.append(User.id.in_(subq))

    paired_filter = paired
    if paired_filter is None and inc.get("paired"):
        paired_filter = inc["paired"][0] == "true"
    if paired_filter is True:
        filters.append(User.id.in_(select(Device.owner_id)))
    elif paired_filter is False:
        filters.append(~User.id.in_(select(Device.owner_id)))

    if free_text:
        for word in free_text.lower().split():
            serial_match = select(Device.owner_id).where(func.lower(Device.serial_number).contains(word))
            filters.append(
                or_(
                    func.lower(User.email).contains(word),
                    func.lower(User.display_name).contains(word),
                    func.lower(User.organization).contains(word),
                    func.lower(User.phone).contains(word),
                    User.id.in_(serial_match),
                )
            )

    where_clause = and_(*filters) if filters else None

    total_stmt = select(func.count(User.id))
    if where_clause is not None:
        total_stmt = total_stmt.where(where_clause)
    total = int(db.scalar(total_stmt) or 0)

    sort_field, _, sort_dir = sort.partition(":")
    desc = sort_dir.lower() == "desc"
    sort_col = {
        "name": User.display_name,
        "email": User.email,
        "role": User.role,
        "created_at": User.created_at,
        "id": User.id,
    }.get(sort_field.lower(), User.id)
    order_expr = [sort_col.desc(), User.id.desc()] if desc else [sort_col.asc(), User.id.asc()]

    rows_stmt = select(User)
    if where_clause is not None:
        rows_stmt = rows_stmt.where(where_clause)
    users = db.scalars(rows_stmt.order_by(*order_expr).offset((page - 1) * limit).limit(limit)).all()
    items = hydrate_accounts_batched(db, users)

    # Server-aggregated facets across all non-admin accounts (2 fast GROUP BY queries)
    role_rows = db.execute(select(User.role, func.count(User.id)).group_by(User.role)).all()
    active_rows = db.execute(select(User.is_active, func.count(User.id)).group_by(User.is_active)).all()
    role_facets = {str(r): int(c) for r, c in role_rows}
    status_facets = {("active" if a else "inactive"): int(c) for a, c in active_rows}

    total_pages = max(1, math.ceil(total / limit)) if total else 1
    return PaginatedAccountsResponse(
        items=items,
        pagination=OffsetPaginationMeta(
            page=page,
            limit=limit,
            total=total,
            total_pages=total_pages,
            has_next=page < total_pages,
            has_prev=page > 1,
        ),
        facets={"role": role_facets, "status": status_facets},
        sort=f"{sort_field.lower() if sort_field else 'id'}:{'desc' if desc else 'asc'}",
    )


@router.get(
    "/api/v1/admin/chambers",
    response_model=PaginatedChambersResponse,
)
def list_admin_chambers_paginated(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=25, ge=1, le=100),
    q: str = Query(default="", max_length=200),
    status_filter: str | None = Query(default=None, alias="status", max_length=32),
    sort: str = Query(default="attention:asc", max_length=40),
    _admin: Principal = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> PaginatedChambersResponse:
    """List registered IoT chambers with exception-first triage sorting, status facets, and offset pagination.

    Requires an active aal2 administrator session; non-admins receive 403. Computes live,
    delayed, offline, and unpaired fleet facets server-side and batches owner plus open-alert
    lookups to prevent N+1 queries as the chamber fleet grows.
    """
    free_text, inc, exc = parse_structured_query(q)
    devices = db.scalars(select(Device).order_by(Device.id.asc())).all()
    owner_ids = {d.owner_id for d in devices}
    owners = {
        u.id: u
        for u in (db.scalars(select(User).where(User.id.in_(owner_ids))).all() if owner_ids else [])
    }
    alert_counts = {
        int(dev_id): int(cnt)
        for dev_id, cnt in db.execute(
            select(Alert.device_id, func.count(Alert.id))
            .where(Alert.device_id.is_not(None), Alert.status != "resolved")
            .group_by(Alert.device_id)
        ).all()
        if dev_id is not None
    }

    now = datetime.now(timezone.utc)
    facets = {"total": len(devices), "live": 0, "delayed": 0, "offline": 0, "unpaired": 0}
    enriched: list[ChamberSummaryItem] = []

    effective_statuses = list(inc.get("status", []))
    if status_filter and status_filter.lower() != "all":
        effective_statuses.append(status_filter.lower())
    excluded_statuses = set(exc.get("status", []))
    serial_tokens = inc.get("serial", [])

    for d in devices:
        conn = _classify_device_connection(d, now)
        facets[conn] = facets.get(conn, 0) + 1
        owner = owners.get(d.owner_id)
        item = ChamberSummaryItem(
            id=d.id,
            name=d.name,
            serial_number=d.serial_number,
            status=d.status,
            connection_state=conn,
            paired=conn != "unpaired",
            owner_id=d.owner_id,
            owner_name=(owner.display_name or owner.email) if owner else f"User #{d.owner_id}",
            owner_organization=(owner.organization or "") if owner else "",
            firmware_version=d.firmware_version,
            open_alert_count=alert_counts.get(d.id, 0),
            last_seen_at=d.last_seen_at,
            created_at=d.created_at,
        )

        if effective_statuses and conn not in effective_statuses and d.status.lower() not in effective_statuses:
            continue
        if conn in excluded_statuses or d.status.lower() in excluded_statuses:
            continue
        if serial_tokens and not all(tok in d.serial_number.lower() for tok in serial_tokens):
            continue
        if free_text:
            hay = f"{item.name} {item.serial_number} {item.owner_name} {item.owner_organization} {item.connection_state}".lower()
            if not all(w in hay for w in free_text.lower().split()):
                continue
        enriched.append(item)

    severity_rank = {"offline": 0, "delayed": 1, "unpaired": 2, "live": 3}
    sort_field, _, sort_dir = sort.partition(":")
    desc = sort_dir.lower() == "desc"
    if sort_field == "name":
        enriched.sort(key=lambda x: (x.name.lower(), x.id), reverse=desc)
    elif sort_field == "serial":
        enriched.sort(key=lambda x: (x.serial_number.lower(), x.id), reverse=desc)
    elif sort_field == "alerts":
        enriched.sort(key=lambda x: (x.open_alert_count, x.id), reverse=desc)
    else:
        enriched.sort(key=lambda x: (severity_rank.get(x.connection_state, 9), -x.open_alert_count, x.id), reverse=desc)

    total = len(enriched)
    total_pages = max(1, math.ceil(total / limit)) if total else 1
    start = (page - 1) * limit
    page_items = enriched[start : start + limit]

    return PaginatedChambersResponse(
        items=page_items,
        pagination=OffsetPaginationMeta(
            page=page,
            limit=limit,
            total=total,
            total_pages=total_pages,
            has_next=page < total_pages,
            has_prev=page > 1,
        ),
        facets=facets,
        sort=sort,
    )


@router.get(
    "/api/v1/admin/audit",
    response_model=CursorAuditResponse,
)
def list_admin_audit_cursor(
    cursor: str | None = Query(default=None, max_length=256),
    limit: int = Query(default=50, ge=1, le=100),
    q: str = Query(default="", max_length=200),
    action: str | None = Query(default=None, max_length=64),
    _admin: Principal = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> CursorAuditResponse:
    """Stream immutable audit log records using deterministic `(created_at DESC, id DESC)` keyset pagination.

    Requires an active aal2 administrator session; non-admins receive 403. Keyset cursors
    guarantee zero skipped or duplicate rows during concurrent writes and avoid deep SQL
    OFFSET scans. Batches actor lookups across both `admins` and `users`.
    """
    free_text, inc, _exc = parse_structured_query(q)
    filters = []
    if cursor:
        cur_ts, cur_id = decode_keyset_cursor(cursor)
        filters.append(
            or_(
                ActivityLog.created_at < cur_ts,
                and_(ActivityLog.created_at == cur_ts, ActivityLog.id < cur_id),
            )
        )

    effective_actions = list(inc.get("action", []))
    if action and action.lower() != "all":
        effective_actions.append(action.lower())
    for act in effective_actions:
        filters.append(func.lower(ActivityLog.action).contains(act))

    if free_text:
        for word in free_text.lower().split():
            filters.append(
                or_(
                    func.lower(ActivityLog.action).contains(word),
                    func.lower(ActivityLog.resource).contains(word),
                )
            )

    stmt = select(ActivityLog)
    if filters:
        stmt = stmt.where(and_(*filters))
    rows = db.scalars(
        stmt.order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc()).limit(limit + 1)
    ).all()

    has_more = len(rows) > limit
    page_rows = rows[:limit]

    user_ids = {r.actor_id for r in page_rows if r.actor_id is not None}
    admin_ids = {r.actor_admin_id for r in page_rows if r.actor_admin_id is not None}
    users_map = {
        u.id: u for u in (db.scalars(select(User).where(User.id.in_(user_ids))).all() if user_ids else [])
    }
    admins_map = {
        a.id: a for a in (db.scalars(select(Admin).where(Admin.id.in_(admin_ids))).all() if admin_ids else [])
    }

    items: list[AuditLogItem] = []
    for r in page_rows:
        if r.actor_admin_id and r.actor_admin_id in admins_map:
            adm = admins_map[r.actor_admin_id]
            actor_name = adm.display_name or adm.email
            actor_role = adm.admin_level
        elif r.actor_id and r.actor_id in users_map:
            usr = users_map[r.actor_id]
            actor_name = usr.display_name or usr.email
            actor_role = usr.role
        else:
            actor_name = "System"
            actor_role = "system"
        items.append(
            AuditLogItem(
                id=r.id,
                action=r.action,
                resource=r.resource,
                owner_id=r.owner_id,
                actor_id=r.actor_id,
                actor_admin_id=r.actor_admin_id,
                actor_name=actor_name,
                actor_role=actor_role,
                created_at=r.created_at,
            )
        )

    next_cursor = encode_keyset_cursor(page_rows[-1].created_at, page_rows[-1].id) if has_more and page_rows else None
    return CursorAuditResponse(
        items=items,
        pagination=CursorPaginationMeta(limit=limit, next_cursor=next_cursor, has_more=has_more),
    )


@router.get(
    "/api/v1/admin/search",
    response_model=UnifiedSearchResponse,
)
def unified_admin_search(
    q: str = Query(default="", max_length=200),
    scope: str = Query(default="all", pattern="^(all|people|chambers|audit)$"),
    limit: int = Query(default=5, ge=1, le=20),
    _admin: Principal = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> UnifiedSearchResponse:
    """Search across accounts, administrators, IoT chambers, and audit logs for the Ctrl+K Command Palette.

    Requires an active aal2 administrator session; growers and evaluators receive 403.
    Returns capped per-group hits with deep-link routes so administrators can jump directly
    to any record without preloading entire database tables in the browser.
    """
    term = q.strip().lower()
    if not term:
        return UnifiedSearchResponse(query="")

    accounts_hits: list[UnifiedSearchHit] = []
    admins_hits: list[UnifiedSearchHit] = []
    chambers_hits: list[UnifiedSearchHit] = []
    audit_hits: list[UnifiedSearchHit] = []

    if scope in {"all", "people"}:
        users = db.scalars(
            select(User)
            .where(
                or_(
                    func.lower(User.email).contains(term),
                    func.lower(User.display_name).contains(term),
                    func.lower(User.organization).contains(term),
                )
            )
            .order_by(User.id.asc())
            .limit(limit)
        ).all()
        accounts_hits = [
            UnifiedSearchHit(
                id=str(u.id),
                kind="account",
                title=u.display_name or u.email,
                subtitle=f"{u.role} · {u.organization or u.email}",
                route=f"/admin/accounts?tab=directory&id={u.id}",
            )
            for u in users
        ]

        admins = db.scalars(
            select(Admin)
            .where(
                or_(
                    func.lower(Admin.email).contains(term),
                    func.lower(Admin.display_name).contains(term),
                    func.lower(Admin.admin_level).contains(term),
                )
            )
            .order_by(Admin.id.asc())
            .limit(limit)
        ).all()
        admins_hits = [
            UnifiedSearchHit(
                id=str(a.id),
                kind="admin",
                title=a.display_name or a.email,
                subtitle=f"{a.admin_level} · {a.email}",
                route=f"/admin/accounts?tab=directory&adminId={a.id}",
            )
            for a in admins
        ]

    if scope in {"all", "chambers"}:
        devices = db.scalars(
            select(Device)
            .where(
                or_(
                    func.lower(Device.name).contains(term),
                    func.lower(Device.serial_number).contains(term),
                    func.lower(Device.status).contains(term),
                )
            )
            .order_by(Device.id.asc())
            .limit(limit)
        ).all()
        chambers_hits = [
            UnifiedSearchHit(
                id=str(d.id),
                kind="chamber",
                title=d.name,
                subtitle=f"{d.serial_number} · {d.status}",
                route=f"/admin/chambers?q={d.serial_number}",
            )
            for d in devices
        ]

    if scope in {"all", "audit"}:
        logs = db.scalars(
            select(ActivityLog)
            .where(
                or_(
                    func.lower(ActivityLog.action).contains(term),
                    func.lower(ActivityLog.resource).contains(term),
                )
            )
            .order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc())
            .limit(limit)
        ).all()
        audit_hits = [
            UnifiedSearchHit(
                id=str(log.id),
                kind="audit",
                title=log.action,
                subtitle=log.resource,
                route=f"/admin/audit?q={log.action}",
            )
            for log in logs
        ]

    return UnifiedSearchResponse(
        query=q.strip(),
        accounts=accounts_hits,
        admins=admins_hits,
        chambers=chambers_hits,
        audit=audit_hits,
    )


@router.post(
    "/api/v1/admin/alerts/bulk-acknowledge",
    response_model=BulkAckAlertsResponse,
)
def bulk_acknowledge_alerts(
    payload: BulkAckAlertsRequest,
    admin: Principal = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> BulkAckAlertsResponse:
    """Acknowledge up to 100 open chamber alerts in a single audited administrator action.

    Requires an active aal2 administrator session; growers and evaluators receive 403.
    Only transitions alerts currently in `open` status to `acknowledged` and appends an
    immutable `bulk_acknowledge_alerts` record to `activity_logs`.
    """
    unique_ids = sorted(set(payload.alert_ids))
    alerts = db.scalars(
        select(Alert).where(Alert.id.in_(unique_ids), Alert.status == "open")
    ).all()
    updated_ids = [a.id for a in alerts]
    for alert in alerts:
        alert.status = "acknowledged"

    if updated_ids:
        db.add(
            ActivityLog(
                owner_id=None,
                action="bulk_acknowledge_alerts",
                resource=f"alerts:{','.join(str(i) for i in updated_ids[:20])} (count={len(updated_ids)})",
                **audit_actor_kwargs(admin),
            )
        )
    db.commit()
    return BulkAckAlertsResponse(updated_count=len(updated_ids), alert_ids=updated_ids)
