"""Staff sign-in only. Mobile writes share web locks and server authorization."""

import json
from datetime import timedelta
from hashlib import sha256
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Header, Query, Request, Response
from pydantic import Field, StrictBool
from sqlalchemy import select, func, text, delete, or_, Float, Integer
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import devices, marketplace, mobile_views as views, workflows as work
from app.auth import get_mobile_user
from app.config import settings
from app.db import get_db
from app.monitoring import set_release_headers
from app.models import (
    User,
    Device,
    DeviceLiveState,
    MobileReceipt,
    StoreListing as Store,
    Alert,
)


def private(response: Response):
    set_release_headers(response)
    response.headers["Vary"] = "Authorization"


router = APIRouter(
    prefix="/api/v1/mobile", tags=["mobile"], dependencies=[Depends(private)]
)
Staff = Annotated[User, Depends(get_mobile_user)]
DB = Annotated[Session, Depends(get_db)]
Key = Annotated[UUID | None, Header(alias="Idempotency-Key")]


def mobile_google_ready(db: Session) -> bool:
    """Fail closed on installations without the mobile Google PKCE guard."""
    if (
        not settings.mobile_google_existing_only
        or db.get_bind().dialect.name != "postgresql"
    ):
        return False
    return bool(
        db.scalar(
            text("""
        SELECT EXISTS (
            SELECT 1 FROM pg_catalog.pg_trigger
            WHERE tgrelid = pg_catalog.to_regclass('auth.flow_state')
              AND tgname = 'sproutsync_mobile_google_guard'
              AND tgfoid = pg_catalog.to_regprocedure('public.sproutsync_mobile_google_guard()')
              AND tgenabled IN ('O', 'A') AND NOT tgisinternal
        )
    """)
        )
    )


@router.get(
    "/config",
    description="Read supported versions, session timing and available capabilities without authentication. Guest requests are anonymous. Only published information is available.",
)
def config(db: DB):
    return dict(
        min_supported_version="0.6.0",
        latest_version="0.6.0",
        idle_timeout_seconds=900,
        idle_warning_seconds=60,
        water_now_enabled=settings.mobile_supervised_irrigation,
        google_existing_only=mobile_google_ready(db),
        photo_uploads_enabled=False,
    )


@router.get(
    "/session",
    description="Verify an existing approved grower or quality checker without creating or linking users. An active approved staff session is required. Mobile access excludes administrators.",
)
def session(user: Staff, db: DB):
    return {**views.session_view(db, user), "config": config(db)}


class Profile(work.Form):
    organization: str | None = Field(default=None, max_length=160)
    phone: str | None = Field(
        default=None, max_length=40, pattern=r"^(?:[+]?[0-9][0-9 ()-]{6,39})?$"
    )


@router.patch(
    "/profile",
    description="Update the current contact details while preserving verified phone and email ownership. An active approved staff session is required. Mobile access excludes administrators.",
)
def profile(body: Profile, user: Staff, db: DB):
    if body.phone is not None and body.phone != user.phone:
        if user.phone_verified_at or user.phone_e164:
            raise HTTPException(409, "Change a verified number through the web portal.")
        user.phone = body.phone
    if body.organization is not None:
        user.organization = body.organization
    work.audit(db, user, "mobileContact", str(user.id))
    db.commit()
    return views.session_view(db, user)


class Preferences(work.Form):
    alerts_enabled: StrictBool
    harvest_enabled: StrictBool
    email_summaries_enabled: StrictBool | None = None


@router.put(
    "/preferences",
    description="Save in-app badge choices and preserve existing optional preferences if left unspecified. An active approved staff session is required. Mobile access excludes administrators.",
)
def preferences(body: Preferences, user: Staff, db: DB):
    db.execute(
        text("""insert into notification_preferences(user_id,alerts_enabled,harvest_enabled,email_summaries_enabled)
        values(:id,:alerts_enabled,:harvest_enabled,coalesce(:email_summaries_enabled,false))
        on conflict(user_id) do update set alerts_enabled=excluded.alerts_enabled,harvest_enabled=excluded.harvest_enabled,
        email_summaries_enabled=coalesce(:email_summaries_enabled,notification_preferences.email_summaries_enabled)"""),
        dict(id=user.id, **body.model_dump()),
    )
    db.commit()
    return views.prefs(db, user)


@router.get(
    "/stores",
    description="Filter and sort approved public stores with a stable page order, cities and statistics. Guest requests are anonymous. Only published information is available.",
)
def stores(
    db: DB,
    q: str = Query("", max_length=120),
    city: str = Query("", max_length=120),
    availability: Literal["available", "limited", "sold_out"] | None = None,
    sort: Literal["top_rated", "lowest_price", "next_harvest"] = "top_rated",
    limit: int = Query(30, ge=1, le=100),
    offset: int = Query(0, ge=0),
):
    scores = (
        text("""select b.owner_id, round(avg(e.rating),1) as avg_score, count(e.id) as cnt
        from evaluations e join batches b on b.id=e.batch_id join users u on u.id=e.evaluator_id
        where u.role='evaluator' and u.is_active=true and e.evaluator_id<>b.owner_id and not b.is_demo
        group by b.owner_id""")
        .columns(owner_id=Integer, avg_score=Float, cnt=Integer)
        .subquery()
    )
    base = marketplace.public_query().outerjoin(
        scores, scores.c.owner_id == Store.owner_id
    )
    public = base.with_only_columns(
        Store.city, Store.availability, scores.c.avg_score
    ).subquery()
    cities = list(db.scalars(select(public.c.city).distinct().order_by(public.c.city)))
    count, stock, avg = db.execute(
        select(
            func.count(),
            func.count().filter(public.c.availability != "sold_out"),
            func.avg(public.c.avg_score),
        ).select_from(public)
    ).one()
    if q.strip():
        base = base.where(
            or_(
                *(
                    c.icontains(q.strip(), autoescape=True)
                    for c in (Store.store_name, Store.city, Store.id)
                )
            )
        )
    if city:
        base = base.where(Store.city == city)
    if availability:
        base = base.where(Store.availability == availability)
    order = {
        "top_rated": scores.c.avg_score.desc().nulls_last(),
        "lowest_price": Store.price_per_kg,
        "next_harvest": Store.next_harvest_at.asc().nulls_last(),
    }[sort]
    total = db.scalar(select(func.count()).select_from(base.subquery()))
    rows = db.execute(
        base.add_columns(scores.c.avg_score, scores.c.cnt)
        .order_by(order, Store.store_name, Store.id)
        .offset(offset)
        .limit(limit)
    ).all()
    warnings = marketplace.public_reviews(db, [r[0].owner_id for r in rows])
    return dict(
        total=total,
        cities=cities,
        has_more=offset + len(rows) < total,
        stats=dict(
            approved_count=count,
            in_stock_count=stock,
            avg_rating=round(float(avg), 1) if avg is not None else None,
        ),
        items=[
            marketplace.public_response(s, {s.owner_id: (rating, n or 0)}, warnings)
            for s, rating, n in rows
        ],
    )


@router.get(
    "/stores/{store_id}",
    description="Open an eligible public listing with independent scores, excluding private observations. Guest requests are anonymous. Only published information is available.",
)
def storefront(store_id: str, db: DB):
    listing = db.scalar(marketplace.public_query().where(Store.id == store_id))
    if not listing:
        raise HTTPException(404, "Store not available")
    # Public feedback contains scores and dates only. Staff notes, IDs, locations,
    # evaluator identities and harvest records have no publication consent flag.
    ratings = (
        db.execute(
            text("""select e.rating,e.created_at from evaluations e join batches b on b.id=e.batch_id
        join users u on u.id=e.evaluator_id where b.owner_id=:owner and u.role='evaluator' and u.is_active=true
        and e.evaluator_id<>b.owner_id and not b.is_demo order by e.created_at desc limit 5"""),
            {"owner": listing.owner_id},
        )
        .mappings()
        .all()
    )
    return dict(
        **marketplace.public_store(store_id, db).model_dump(),
        ratings=[dict(r) for r in ratings],
        latest_harvest=None,
    )


def reserve(db, scope, key, route, payload):
    if not key or key.version != 4:
        raise HTTPException(422, "A UUID v4 Idempotency-Key is required.")
    receipt = sha256(f"{scope}:{key}".encode()).hexdigest()
    digest = sha256(
        json.dumps([route, payload], sort_keys=True, default=str).encode()
    ).hexdigest()
    if db.get_bind().dialect.name == "postgresql":
        db.execute(
            text("select pg_advisory_xact_lock(hashtextextended(:k,0))"), {"k": receipt}
        )
    item = db.get(MobileReceipt, receipt)
    if item:
        if item.digest != digest or item.result is None:
            raise HTTPException(
                409,
                "Request already used or awaiting confirmation. Check its status before continuing.",
            )
        return item
    db.execute(
        delete(MobileReceipt).where(
            MobileReceipt.created_at < work.now() - timedelta(days=7)
        )
    )
    item = MobileReceipt(key=receipt, digest=digest, created_at=work.now())
    db.add(item)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            409, "A matching request is being saved. Refresh first."
        ) from exc
    return item


def finish(db, receipt, result):
    receipt.result = result
    db.commit()
    return result


class Report(work.Form):
    reason: Literal[
        "Incorrect price or stock",
        "Unreachable contact",
        "Pickup / location issue",
        "Food safety concern",
        "Other",
    ]
    details: str = Field(min_length=15, max_length=500)
    confirmed: Literal[True]


@router.post(
    "/stores/{store_id}/report",
    status_code=201,
    description="Report a visible store for administrator review with a confirmed reason and limited attempts. Guest requests are anonymous. Only published information is available.",
)
def report(store_id: str, body: Report, request: Request, db: DB, key: Key = None):
    data = work.parse(
        work.PublicReportInput,
        dict(
            storeId=store_id, reason=body.reason, details=body.details, source="mobile"
        ),
    )
    work.check_report_limit(request, db)
    receipt = reserve(db, "buyer", key, "report", data.model_dump())
    if receipt.result:
        return receipt.result
    rid = work.save_public_report(data, request, db, commit=False)
    return finish(
        db,
        receipt,
        dict(
            ok=True,
            report_code="SS-" + rid[:8].upper(),
            message="Sent for administrator review.",
        ),
    )


@router.get(
    "/grower/home",
    description="Load the signed-in grower’s chambers, open alerts, tray occupancy and measured watering history. An active approved staff session is required. Mobile access excludes administrators.",
)
def grower(user: Staff, db: DB):
    work.require(user, "operator")
    return views.workspace(db, user)


@router.get(
    "/grower/trays",
    description="Filter a page of batches in the current grower workspace with linked slots and approved profiles. An active approved staff session is required. Mobile access excludes administrators.",
)
def trays(
    user: Staff,
    db: DB,
    q: str = Query("", max_length=100),
    status: str | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=200),
):
    work.require(user, "operator")
    return views.workspace(db, user, query=q, status=status, offset=offset, limit=limit)


@router.get(
    "/grower/history",
    description="Read the grower’s activity timeline from newest to oldest using the last returned cursor. An active approved staff session is required. Mobile access excludes administrators.",
)
def timeline(user: Staff, db: DB, before: int | None = None):
    work.require(user, "operator")
    return views.history(db, user, before)


@router.get(
    "/grower/batches/{batch_id}",
    description="Inspect batch detail, evidence and permitted next actions under ownership or active evaluator access. An active approved staff session is required. Mobile access excludes administrators.",
)
def batch(batch_id: int, user: Staff, db: DB):
    return views.batch_view(db, user, batch_id)


@router.get(
    "/grower/machine",
    description="Read owned or granted chambers, timestamped telemetry and repair history without issuing a command. An active approved staff session is required. Mobile access excludes administrators.",
)
def conditions(user: Staff, db: DB):
    return views.machine(db, views.scope(db, user))


@router.get(
    "/evaluator/home",
    description="Show oldest assigned or unclaimed checks and a rolling thirty-day completed count for this evaluator. An active approved staff session is required. Mobile access excludes administrators.",
)
@router.get(
    "/evaluator/requests",
    description="Browse granted batches, actionable checks and completed score breakdowns in the authorized queue. An active approved staff session is required. Mobile access excludes administrators.",
)
def evaluator(user: Staff, db: DB, offset: int = Query(0, ge=0)):
    work.require(user, "evaluator")
    return views.workspace(db, user, offset=offset)


@router.get(
    "/notifications",
    description="Read the current recipient’s notices and visible alert receipts with an optional unread filter. An active approved staff session is required. Mobile access excludes administrators.",
)
def notifications(user: Staff, db: DB, unread: bool = False):
    return {"items": views.inbox(db, user, unread)}


class Mark(work.Form):
    ids: list[str] = Field(default_factory=list, max_length=500)
    mark_all: StrictBool = False


@router.post(
    "/notifications/read",
    description="Mark the supplied notice identifiers or the current inbox page as read for this recipient only. An active approved staff session is required. Mobile access excludes administrators.",
)
def read(body: Mark, user: Staff, db: DB, key: Key = None):
    receipt = reserve(db, user.id, key, "read", body.model_dump())
    if receipt.result:
        return receipt.result
    if body.mark_all:
        previous = []
        while ids := [n["id"] for n in views.inbox(db, user, True)]:
            if ids == previous:
                raise HTTPException(409, "Inbox changed. Refresh and try again.")
            previous = ids
            work.mark_read(db, user, ids)
            db.flush()
    else:
        work.mark_read(db, user, body.ids)
    return finish(db, receipt, {"ok": True})


GROWER = {
    "startBatch",
    "beginGrowing",
    "markReady",
    "recordHarvest",
    "recordSanitation",
    "addBatchNote",
    "cancelBatch",
    "requestEvaluation",
    "ackAlert",
    "resolveAlert",
    "addMaintenance",
    "closeMaintenance",
    "recordTankEvent",
}
CHECKER = {"claimEvaluation", "submitEvaluation"}


@router.post(
    "/actions/{action}",
    description="Perform an allowlisted role-specific transition under the same locks and validations as web clients. An active approved staff session is required. Mobile access excludes administrators.",
)
def action(action: str, body: work.ActionInput, user: Staff, db: DB, key: Key = None):
    if action not in (GROWER if user.role == "operator" else CHECKER) | {
        "markNotices",
        "requestNameChange",
    }:
        raise HTTPException(403, "This action is unavailable for this mobile role.")
    receipt = reserve(db, user.id, key, action, body.args)
    if receipt.result:
        return receipt.result
    args = body.args
    device_id = None
    if action == "startBatch":
        form = args[0] if args and isinstance(args[0], dict) else {}
        device_id = work.integer([form.pop("chamberId", None)], 0)
    if action == "submitEvaluation":
        form = args[1] if len(args) > 1 and isinstance(args[1], dict) else {}
        obs = form.get("observations")
        if (
            form.pop("attested", None) is not True
            or not isinstance(obs, str)
            or not 20 <= len(obs.strip()) <= 500
        ):
            raise HTTPException(
                422, "Confirm the sample and include 20–500 characters of observations."
            )
    if action == "recordHarvest":
        if (
            len(args) < 2
            or not isinstance(args[1], dict)
            or args[1].pop("drained", None) is not True
        ):
            raise HTTPException(422, "Confirm the drained weight first.")
    if (
        action == "requestEvaluation"
        and len(args) > 3
        and args[3] not in ("Pickup at the chamber", "Deliver to the evaluator")
    ):
        raise HTTPException(422, "Choose the sample handoff.")
    if action == "requestEvaluation" and not list(work.reviewers(db, user.id)):
        raise HTTPException(
            409, "Share access with a quality checker on the web portal first."
        )
    handoff = args[3] if action == "requestEvaluation" and len(args) > 3 else None
    result = work.run_action(
        action, body, user, db, device_id=device_id, handoff=handoff, commit=False
    )
    return finish(db, receipt, result)


class Water(work.Form):
    action: Literal["pump_on", "valve_on", "all_off"]
    confirmed_safe: StrictBool = False


@router.post(
    "/grower/chambers/{device_id}/water-now",
    description="Request a supervised relay action on an owned controller. A broker acknowledgment cannot confirm water flow. An active approved staff session is required. Mobile access excludes administrators.",
)
def water(device_id: int, body: Water, user: Staff, db: DB, key: Key = None):
    work.require(user, "operator")
    device = db.scalar(
        select(Device).where(
            Device.id == device_id,
            Device.owner_id == user.id,
            Device.is_demo.is_(False),
        )
    )
    if not device:
        raise HTTPException(404, "Chamber not available.")
    start = body.action != "all_off"
    if start and not body.confirmed_safe:
        raise HTTPException(422, "Supervised confirmation required.")
    live = db.get(DeviceLiveState, device.id)
    state = views.chamber(device, live)
    values = state["latest"]
    clean = values["water_level_percent"]
    waste = values["wastewater_level_percent"]
    tank_ok = all(
        isinstance(v, (int, float)) and not isinstance(v, bool) and 0 <= v <= 100
        for v in (clean, waste)
    )
    tank_ok = (
        tank_ok
        and clean >= settings.mobile_min_clean_percent
        and waste <= settings.mobile_max_waste_percent
    )
    if start:
        if not state["online"]:
            raise HTTPException(
                409, "Offline or stale readings. Wait for a fresh chamber packet."
            )
        if values["sd_ok"] is not True or values["sensor_status"] not in (
            "OK",
            "NORMAL",
        ):
            raise HTTPException(
                409, "Sensor or storage health is unconfirmed. Check the chamber."
            )
        if not tank_ok:
            raise HTTPException(
                409,
                "Check both tanks. Levels are missing or outside the configured limits.",
            )
        if db.scalar(
            select(Alert.id).where(
                Alert.device_id == device.id,
                Alert.status != "resolved",
                Alert.severity == "critical",
            )
        ):
            raise HTTPException(409, "Resolve the critical chamber fault first.")
        if not settings.mobile_supervised_irrigation:
            raise HTTPException(
                503, "Remote starts are disabled pending supervised equipment checks."
            )
    receipt = reserve(db, user.id, key, f"water:{device.id}", body.model_dump())
    if receipt.result:
        return receipt.result
    # Commit the reservation BEFORE a non-transactional publish. An interrupted
    # command must never be sent again by a network retry.
    db.commit()
    result = devices.control_actuators(
        device_id,
        devices.ActuatorControlRequest(request_id=key, **body.model_dump()),
        user,
        db,
    )
    return finish(
        db,
        receipt,
        dict(
            **result,
            broker_ack=True,
            tanks_ok=tank_ok,
            flow_confirmed=False,
            note="Broker acknowledged. Check physical flow locally.",
        ),
    )
