"""Validated operations for staff, growers and independent evaluators.

Only this service can write workflow records. Each action fixes the actor, owner,
transition and allowed fields; input is never applied as a generic database patch.
No action publishes MQTT commands or changes an original sensor measurement.
"""
from datetime import datetime, timedelta, timezone
from hashlib import sha256
import math
import json
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, JsonValue, StrictInt, ValidationError, model_validator
from sqlalchemy import delete, func, or_, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import Principal, audit_actor_kwargs, get_current_user, grant_actor_kwargs, is_admin_record
from app.db import get_db
from app.models import (
    ActivityLog,
    Admin,
    AdminAlertReceipt,
    Alert,
    AlertReceipt,
    Batch,
    Device,
    EvaluatorAccess,
    ReportAttempt,
    StoreListing,
    StoreModeration,
    User,
    WorkflowRecord,
    WorkspaceNotice,
)
from app.permissions import canonical_role

router = APIRouter(prefix="/api/v1/workflow", tags=["workspace"])


def now():
    return datetime.now(timezone.utc)


def iso(value):
    return value.isoformat() if value else ""


def role(user):
    return canonical_role(user.role)


def require(user, *roles):
    if not user.is_active or role(user) not in roles:
        raise HTTPException(403, "Your role does not permit this action")


def owners(db, user):
    if role(user) == "admin":
        return None
    if role(user) == "operator":
        return [user.id]
    if role(user) == "evaluator":
        return list(db.scalars(select(EvaluatorAccess.owner_id).where(or_(
            EvaluatorAccess.evaluator_id == user.id,
            (EvaluatorAccess.evaluator_id.is_(None)) & (func.lower(EvaluatorAccess.evaluator_email) == user.email.lower()),
        ))))
    return []


def evaluator_grant(user):
    return or_(EvaluatorAccess.evaluator_id == user.id,
               (EvaluatorAccess.evaluator_id.is_(None)) & (func.lower(EvaluatorAccess.evaluator_email) == user.email.lower()))


def allowed_owner(db, user, owner_id):
    # Keep the grant locked through claim/submission so revocation is atomic.
    return db.scalar(select(EvaluatorAccess.id).where(
        EvaluatorAccess.owner_id == owner_id, evaluator_grant(user)).with_for_update()) is not None


def revoke(db, reviewer, owner_id=None):
    grants = select(EvaluatorAccess).where(evaluator_grant(reviewer))
    if owner_id is not None:
        grants = grants.where(EvaluatorAccess.owner_id == owner_id)
    records = db.scalars(grants.order_by(EvaluatorAccess.id).with_for_update()).all()
    if not records and owner_id is not None:
        raise HTTPException(404, "Evaluator grant not found")
    for grant in records:
        db.delete(grant)
    for check in db.scalars(select(WorkflowRecord).where(
        WorkflowRecord.owner_id.in_([g.owner_id for g in records]),
        WorkflowRecord.kind == "quality", WorkflowRecord.assignee_id == reviewer.id,
        WorkflowRecord.status.in_(["pending", "in_progress"])).with_for_update()):
        check.assignee_id = None
        check.status = "pending"
        check.payload = {k: v for k, v in check.payload.items() if k != "claimedAt"}


def notify(db, recipients, kind, title, body, page):
    for recipient in set(recipients):
        if isinstance(recipient, tuple) and len(recipient) == 2 and recipient[0] == "admin":
            db.add(WorkspaceNotice(recipient_admin_id=recipient[1], kind=kind, title=title, body=body, page=page))
        else:
            db.add(WorkspaceNotice(recipient_id=recipient, kind=kind, title=title, body=body, page=page))


def administrators(db):
    admin_recipients = [("admin", aid) for aid in db.scalars(select(Admin.id).where(Admin.is_active.is_(True)))]
    legacy_user_admins = list(db.scalars(select(User.id).where(User.is_active.is_(True), User.role.in_(["admin", "superadmin"]))))
    return admin_recipients + legacy_user_admins


def reviewers(db, owner):
    return db.scalars(select(User.id).join(EvaluatorAccess, or_(
        User.id == EvaluatorAccess.evaluator_id,
        (EvaluatorAccess.evaluator_id.is_(None)) & (func.lower(User.email) == func.lower(EvaluatorAccess.evaluator_email)),
    )).where(EvaluatorAccess.owner_id == owner, User.is_active.is_(True), User.role == "evaluator"))


def mark_read(db, user, ids):
    if not isinstance(ids, list) or len(ids) > 500 or any(not isinstance(i, str) or len(i) > 36 for i in ids):
        raise HTTPException(422, "Invalid notification list")
    alerts = [integer([i[6:]], 0) for i in ids if i.startswith("alert:")]
    if alerts:
        if is_admin_record(user):
            db.scalar(select(Admin.id).where(Admin.id == user.id).with_for_update())
        else:
            db.scalar(select(User.id).where(User.id == user.id).with_for_update())
        permitted = select(Alert.id).where(Alert.id.in_(alerts))
        scope = owners(db, user)
        if scope is not None:
            permitted = permitted.where(Alert.owner_id.in_(scope))
        for alert in db.scalars(permitted):
            if is_admin_record(user):
                if not db.get(AdminAlertReceipt, (user.id, alert)):
                    db.add(AdminAlertReceipt(recipient_admin_id=user.id, alert_id=alert))
            elif not db.get(AlertReceipt, (user.id, alert)):
                db.add(AlertReceipt(recipient_id=user.id, alert_id=alert))
    recipient_filter = (
        WorkspaceNotice.recipient_admin_id == user.id
        if is_admin_record(user)
        else WorkspaceNotice.recipient_id == user.id
    )
    for notice in db.scalars(select(WorkspaceNotice).where(
        recipient_filter, WorkspaceNotice.id.in_(ids),
        WorkspaceNotice.read_at.is_(None)).with_for_update()):
        notice.read_at = now()


def record(db, record_id, kind=None):
    row = db.scalar(select(WorkflowRecord).where(WorkflowRecord.id == record_id).with_for_update())
    if not row or kind and row.kind != kind:
        raise HTTPException(404, "Record not found")
    return row


def own_batch(db, user, batch_id):
    require(user, "operator")
    row = db.scalar(select(Batch).where(Batch.id == batch_id, Batch.owner_id == user.id, Batch.is_demo.is_(False)).with_for_update())
    if not row:
        raise HTTPException(404, "Batch not found")
    return row


def audit(db, user, action, target, owner_id=None):
    resolved_owner = owner_id if owner_id is not None else (None if is_admin_record(user) else user.id)
    db.add(ActivityLog(owner_id=resolved_owner, action=action[:64], resource=str(target)[:255], **audit_actor_kwargs(user)))


class Form(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid", allow_inf_nan=False)


class ActionInput(Form):
    args: list[JsonValue] = Field(default_factory=list, max_length=8)

    @model_validator(mode="after")
    def bound_document(self):
        if len(json.dumps(self.args, separators=(",", ":"))) > 16384:
            raise ValueError("Workflow requests must be smaller than 16 KB")
        return self


class StartBatchInput(Form):
    tray: int = Field(strict=True, ge=1, le=3)
    seedKg: float = Field(strict=True, ge=0.5, le=3, allow_inf_nan=False)
    seedLot: str = Field(min_length=4, max_length=120, pattern=r"^[A-Za-z0-9-]+$")
    profileId: str = Field(default="", max_length=36)
    notes: str = Field(default="", max_length=2000)


class HarvestInput(Form):
    marketableKg: float = Field(strict=True, ge=0, le=1000, allow_inf_nan=False)
    rejectedKg: float = Field(strict=True, ge=0, le=1000, allow_inf_nan=False)
    reason: str = Field(min_length=1, max_length=1000)
    at: datetime


class ScoreInput(Form):
    rating: int = Field(ge=1, le=5, strict=True)
    criteria: dict[str, StrictInt]
    observations: str = Field(min_length=10, max_length=3000)
    discrepancy: str = Field(default="", max_length=1000)
    photo: bool = Field(default=False, strict=True)


class ProfileInput(BaseModel):
    name: str = Field(min_length=3, max_length=120)
    growDays: float = Field(ge=1, le=30, allow_inf_nan=False)
    turnaroundDays: float = Field(ge=0, le=7, allow_inf_nan=False)
    rinseEveryH: float = Field(ge=0.25, le=24, allow_inf_nan=False)
    rinseSecondsPerTray: int = Field(ge=1, le=300)
    ranges: dict[str, list[float]]
    lowFreshPct: float = Field(ge=1, le=99, allow_inf_nan=False)
    highWastePct: float = Field(ge=1, le=99, allow_inf_nan=False)
    note: str = Field(min_length=10, max_length=1000)


CRITERIA = {"Appearance & color", "Length & uniformity", "Freshness & odor", "Texture & crispness"}
SANITATION = {"Tray washed and rinsed", "Spray nozzles flushed", "Drain line cleared", "Approved sanitizing cycle finished", "Looked clean and smelled fresh"}


def string(args, index, minimum=1, maximum=2000):
    value = args[index] if len(args) > index else None
    if not isinstance(value, str) or not minimum <= len(value.strip()) <= maximum:
        raise HTTPException(422, "Check the required text fields")
    return value.strip()


def integer(args, index):
    value = args[index] if len(args) > index else None
    if isinstance(value, bool) or not isinstance(value, (str, int)) or not str(value).isascii() or not str(value).isdigit():
        raise HTTPException(422, "A valid record ID is required")
    if len(str(value)) > 10 or not 1 <= int(value) <= 2147483647:
        raise HTTPException(422, "Record ID is outside the supported range")
    return int(value)


def parse(model, value):
    try:
        return model.model_validate(value)
    except ValidationError as error:
        raise HTTPException(422, "Check the form values and try again") from error


def add(db, kind, user, status, payload, **values):
    owner_cols = {"owner_admin_id": user.id, "owner_id": None} if is_admin_record(user) else {"owner_id": user.id, "owner_admin_id": None}
    row = WorkflowRecord(kind=kind, status=status, payload=payload, **owner_cols, **values)
    db.add(row)
    db.flush()
    return row


def batch_details(db, batch, user):
    row = db.scalar(select(WorkflowRecord).where(WorkflowRecord.kind == "batch", WorkflowRecord.batch_id == batch.id).with_for_update())
    return row or add(db, "batch", user, "active", {}, batch_id=batch.id, record_key=str(batch.id))


def reinstate_after_review(db, listing, actor, report_id=None):
    if report_id:
        decision = db.scalar(select(StoreModeration).where(StoreModeration.store_id == listing.id).order_by(StoreModeration.created_at.desc(), StoreModeration.id.desc()).limit(1))
        if decision and report_id not in decision.reason:
            raise HTTPException(409, "This store has a newer moderation decision. Review the current case before restoring it")
    reports = db.scalars(select(WorkflowRecord).where(WorkflowRecord.kind == "report", WorkflowRecord.owner_id == listing.owner_id).with_for_update()).all()
    cleared = {r.id for r in reports if report_id is None or r.id == report_id}
    for report in reports:
        if report.id in cleared:
            report.payload = {**report.payload, "reinstated": True}
    account = db.scalar(select(WorkflowRecord).where(WorkflowRecord.kind == "account", WorkflowRecord.owner_id == listing.owner_id).order_by(WorkflowRecord.created_at.desc(), WorkflowRecord.id.desc()).limit(1))
    owner = db.get(User, listing.owner_id)
    if owner and not owner.is_active and account and account.status == "suspended" and account.payload.get("reportId") in cleared:
        owner.is_active = True
        db.add(WorkflowRecord(kind="account", owner_id=owner.id, status="active", payload={"statusNote": "Moderation suspension lifted after review", "by": actor.display_name}))
    listing.moderation = "visible"
    listing.updated_at = now()


@router.get("/state")
def state(user: Principal = Depends(get_current_user), db: Session = Depends(get_db), response: Response = None, before: str | None = None):
    """Read private workflow records for the verified active session.

    Administrators govern all records. Growers receive their own records and
    granted evaluator identities; evaluators receive only explicitly shared
    batch/quality context. Pending users can read their own application. Returns
    at most 500 records, newest first. Pass nextCursor as before for older records. This read never sends equipment commands.
    """
    if response is not None:
        response.headers["Cache-Control"] = "no-store"
        response.headers["Vary"] = "Authorization"
    scope = owners(db, user)
    require(user, "admin", "operator", "evaluator", "pending")
    query = select(WorkflowRecord).order_by(WorkflowRecord.created_at.desc(), WorkflowRecord.id.desc()).limit(501)
    if scope is not None:
        query = query.where(or_(
            WorkflowRecord.owner_id == user.id,
            (WorkflowRecord.kind.in_(["batch", "quality", "alert"])) & WorkflowRecord.owner_id.in_(scope),
            (WorkflowRecord.kind == "profile") & (WorkflowRecord.status != "draft") & (role(user) != "pending"),
        ))
    if before is not None:
        anchor = db.scalar(query.where(WorkflowRecord.id == before))
        if not anchor:
            raise HTTPException(422, "History cursor is no longer available")
        stamp = select(WorkflowRecord.created_at).where(WorkflowRecord.id == before).correlate(None).scalar_subquery()
        query = query.where(or_(WorkflowRecord.created_at < stamp,
                           (WorkflowRecord.created_at == stamp) & (WorkflowRecord.id < anchor.id)))
    rows = db.scalars(query).all()
    output = {"batchDetails": [], "evaluations": [], "applications": [], "nameRequests": [], "tickets": [], "reports": [], "maintenance": [], "profiles": [], "people": [], "accountStates": [], "alertResponses": []}
    output["nextCursor"] = rows[499].id if len(rows) > 500 else None
    if before is None:
        notice_filter = (
            WorkspaceNotice.recipient_admin_id == user.id
            if is_admin_record(user)
            else WorkspaceNotice.recipient_id == user.id
        )
        output["notices"] = [
            {"id": n.id, "to": str(user.id), "kind": n.kind, "title": n.title, "body": n.body,
             "at": iso(n.created_at), "readBy": [str(user.id)] if n.read_at else [], "page": n.page}
            for n in db.scalars(select(WorkspaceNotice).where(notice_filter)
                                .order_by(WorkspaceNotice.created_at.desc(), WorkspaceNotice.id.desc()).limit(100))
        ]
        if is_admin_record(user):
            output["readAlerts"] = [f"alert:{i}" for i in db.scalars(select(AdminAlertReceipt.alert_id).where(
                AdminAlertReceipt.recipient_admin_id == user.id).order_by(AdminAlertReceipt.read_at.desc()).limit(500))]
        else:
            output["readAlerts"] = [f"alert:{i}" for i in db.scalars(select(AlertReceipt.alert_id).where(
                AlertReceipt.recipient_id == user.id).order_by(AlertReceipt.read_at.desc()).limit(500))]
    for row in rows[:500]:
        data = {key: value for key, value in row.payload.items() if not key.startswith("_")}
        data["id"] = row.id
        if row.kind == "batch":
            data.update(batchId=str(row.batch_id))
            output["batchDetails"].append(data)
        elif row.kind == "quality":
            data.update(batchId=str(row.batch_id), operatorId=str(row.owner_id), evaluatorId=str(row.assignee_id) if row.assignee_id else None, status=row.status, requestedAt=iso(row.created_at))
            output["evaluations"].append(data)
        elif row.kind == "application":
            if role(user) == "admin" or row.owner_id == user.id:
                data.update(userId=str(row.owner_id), submittedAt=iso(row.created_at), status=row.status)
                output["applications"].append(data)
        elif row.kind == "name":
            data.update(userId=str(row.owner_id), at=iso(row.created_at), status=row.status)
            output["nameRequests"].append(data)
        elif row.kind == "ticket":
            data.update(userId=str(row.owner_id), at=iso(row.created_at), status=row.status)
            output["tickets"].append(data)
        elif row.kind == "report":
            data.update(operatorId=str(row.owner_id), createdAt=iso(row.created_at), status=row.status)
            output["reports"].append(data)
        elif row.kind == "maintenance":
            data.update(at=iso(row.created_at), status=row.status)
            output["maintenance"].append(data)
        elif row.kind == "profile":
            data.update(status=row.status)
            output["profiles"].append(data)
        elif row.kind == "account":
            data.update(userId=str(row.owner_id), status=row.status, at=iso(row.created_at))
            output["accountStates"].append(data)
        elif row.kind == "alert":
            output["alertResponses"].append(data)
    if before is not None:
        return output
    if role(user) == "evaluator":
        people = db.scalars(select(User).where(User.id.in_(scope or []), User.is_active.is_(True), User.role == "operator").limit(500))
    elif role(user) == "operator":
        grants = db.scalars(select(EvaluatorAccess).where(EvaluatorAccess.owner_id == user.id)).all()
        ids = [g.evaluator_id for g in grants if g.evaluator_id]
        emails = [g.evaluator_email.lower() for g in grants if g.evaluator_id is None]
        people = db.scalars(select(User).where(User.is_active.is_(True), User.role == "evaluator", or_(User.id.in_(ids), func.lower(User.email).in_(emails))).limit(500))
    else:
        people = []
    output["people"] = [
        {
            "id": str(p.id),
            "name": p.display_name,
            "org": p.organization,
            "role": p.role,
            "status": "active",
            "emailVerified": bool(p.onboarding_email_verified_at),
            "phoneVerified": bool(p.phone_verified_at),
        }
        for p in people
    ]
    return output


@router.post("/actions/{action}")
def perform(action: str, body: ActionInput, user: Principal = Depends(get_current_user), db: Session = Depends(get_db)):
    """Save a role-authorized workflow transition and its attributable audit event.

    Supported actions cover production traceability, independent quality checks,
    staff applications, corrections, support, maintenance and moderation. The
    server validates each action's argument types, ownership and current state.
    Conflicts return 409, invalid forms 422 and denied roles 403. These writes do
    not operate pumps, rewrite sensor measurements or report external delivery.
    """
    return run_action(action, body, user, db)


def run_action(action, body, user, db, *, device_id=None, handoff=None, commit=True):
    """A mobile caller can include the receipt in this same transaction."""
    args = body.args
    target = ""
    result_id = None
    try:
        require(user, "admin", "operator", "evaluator", "pending")
        if action == "markNotices":
            mark_read(db, user, args[0] if args else None)
            if commit:
                db.commit()
            return {"ok": True}
        if action == "revokeEvaluator":
            require(user, "operator", "admin")
            owner = integer(args, 1) if role(user) == "admin" else user.id
            reviewer = db.get(User, integer(args, 0))
            if not reviewer:
                raise HTTPException(404, "Evaluator grant not found")
            revoke(db, reviewer, owner)
            target = f"grower:{owner}/evaluator:{reviewer.id}"
        elif action == "startBatch":
            require(user, "operator")
            form = parse(StartBatchInput, args[0] if args else {})
            eligible = select(Device).where(Device.owner_id == user.id, Device.is_demo.is_(False))
            if device_id is not None:
                eligible = eligible.where(Device.id == device_id)
            device = db.scalar(eligible.order_by(Device.id).with_for_update())
            if not device:
                raise HTTPException(409, "Connect your chamber before starting a batch")
            tray = db.execute(text("select id from trays where device_id=:device and owner_id=:owner and position=:position"), {"device": device.id, "owner": user.id, "position": form.tray}).scalar()
            if tray is None:
                # Existing assigned controllers may predate tray initialization.
                # The owning device row is locked before creating its positions.
                tray = db.execute(text("insert into trays(owner_id,device_id,position) values(:owner,:device,:position) returning id"), {"device": device.id, "owner": user.id, "position": form.tray}).scalar_one()
            if db.scalar(select(Batch.id).where(Batch.tray_id == tray, Batch.status == "active")):
                raise HTTPException(409, "This tray is busy. Harvest and clean it before starting another batch")
            operating = None
            if form.profileId:
                operating = db.scalar(select(WorkflowRecord).where(WorkflowRecord.id == form.profileId, WorkflowRecord.kind == "profile", WorkflowRecord.status == "approved"))
                if not operating:
                    raise HTTPException(422, "Choose an approved reference profile or leave it unassigned")
            batch = Batch(owner_id=user.id, tray_id=tray, code=f"B-{uuid4().hex[:10].upper()}", seed_type="Mung beans", seed_weight_grams=form.seedKg * 1000, stage="soaking", status="active", started_at=now(), notes=form.notes)
            db.add(batch)
            db.flush()
            suggested_code = f"B-{batch.id:03d}"
            if not db.scalar(select(Batch.id).where(Batch.owner_id == user.id, Batch.code == suggested_code, Batch.id != batch.id)):
                batch.code = suggested_code
            data = form.model_dump()
            if operating:
                batch.target_harvest_at = now() + timedelta(days=operating.payload["growDays"])
            data.update(chamberId=str(device.id), operatorNotes=[])
            add(db, "batch", user, "active", data, batch_id=batch.id, record_key=str(batch.id))
            target = result_id = str(batch.id)
        elif action in {"beginGrowing", "markReady", "cancelBatch", "recordHarvest", "recordSanitation", "addBatchNote"}:
            batch = own_batch(db, user, integer(args, 0))
            detail = batch_details(db, batch, user)
            data = dict(detail.payload)
            if action == "beginGrowing":
                if batch.stage != "soaking" or batch.status != "active":
                    raise HTTPException(409, "Only a soaking batch can begin growing")
                batch.stage = "growing"
                data["growingAt"] = iso(now())
            elif action == "markReady":
                if batch.stage not in {"rinsing", "growing"} or batch.status != "active":
                    raise HTTPException(409, "Only a growing batch can be marked ready")
                batch.stage = "ready"
                data["readyAt"] = iso(now())
            elif action == "cancelBatch":
                if batch.status != "active" or batch.stage == "harvested":
                    raise HTTPException(409, "This batch cannot be stopped")
                batch.status = "archived"
                data.update(closedReason=string(args, 1, 5, 1000), stopped=True)
            elif action == "recordHarvest":
                if batch.stage != "ready" or batch.status != "active":
                    raise HTTPException(409, "Mark the batch ready before recording its harvest")
                form = parse(HarvestInput, args[1] if len(args) > 1 else {})
                if form.at.tzinfo is None or form.at > now() or form.at.timestamp() < batch.started_at.replace(tzinfo=timezone.utc).timestamp():
                    raise HTTPException(422, "Harvest time must follow the batch start and cannot be in the future")
                if form.marketableKg + form.rejectedKg <= 0:
                    raise HTTPException(422, "Record a positive total harvested weight")
                data["harvest"] = {**form.model_dump(mode="json"), "by": user.display_name}
                batch.stage = "harvested"
            elif action == "recordSanitation":
                if batch.stage != "harvested" or batch.status != "active":
                    raise HTTPException(409, "Only a harvested tray can be released after cleaning")
                checks = args[1] if len(args) > 1 else []
                if not isinstance(checks, list) or any(not isinstance(c, str) for c in checks) or len(checks) != len(SANITATION) or set(checks) != SANITATION:
                    raise HTTPException(422, "Complete the cleaning checklist before releasing the tray")
                data["sanitation"] = {"at": iso(now()), "by": user.display_name, "checklist": checks}
                batch.status = "archived"
            else:
                notes = list(data.get("operatorNotes", []))
                if len(notes) >= 200:
                    raise HTTPException(409, "This batch has reached its note limit")
                notes.append({"id": str(uuid4()), "at": iso(now()), "by": user.display_name, "text": string(args, 1, 2, 1000)})
                data["operatorNotes"] = notes
            detail.payload = data
            target = str(batch.id)
        elif action == "requestEvaluation":
            batch = own_batch(db, user, integer(args, 0))
            if batch.stage not in {"ready", "harvested"}:
                raise HTTPException(409, "A quality check needs a ready or harvested batch")
            # The batch lock serializes requests and claims for the same batch.
            if db.scalar(select(WorkflowRecord.id).where(WorkflowRecord.kind == "quality", WorkflowRecord.batch_id == batch.id, WorkflowRecord.status.in_(["pending", "in_progress"]))):
                raise HTTPException(409, "This batch already has an open quality check")
            assignee = integer(args, 1) if len(args) > 1 and args[1] else None
            if assignee:
                evaluator = db.get(User, assignee)
                if not evaluator or not evaluator.is_active or role(evaluator) != "evaluator" or not allowed_owner(db, evaluator, user.id):
                    raise HTTPException(422, "Choose an active evaluator with access to your workspace")
            row = add(db, "quality", user, "pending", {"requestedBy": user.display_name, "notes": string(args, 2, 0, 300)}, batch_id=batch.id, assignee_id=assignee)
            if handoff is not None:
                row.payload = {**row.payload, "handoff": handoff}
            target = result_id = row.id
        elif action in {"claimEvaluation", "submitEvaluation"}:
            require(user, "evaluator")
            check_id = string(args, 0)
            owner = db.scalar(select(WorkflowRecord.owner_id).where(WorkflowRecord.id == check_id, WorkflowRecord.kind == "quality"))
            if not owner or not allowed_owner(db, user, owner):
                raise HTTPException(404, "Quality check not found")
            row = record(db, check_id, "quality")
            if row.assignee_id not in {None, user.id}:
                raise HTTPException(404, "Quality check not found")
            data = dict(row.payload)
            if action == "claimEvaluation":
                if row.status != "pending":
                    raise HTTPException(409, "Another evaluator has already taken this request")
                row.assignee_id, row.status = user.id, "in_progress"
                data["claimedAt"] = iso(now())
            else:
                if row.status != "in_progress" or row.assignee_id != user.id:
                    raise HTTPException(409, "Take this request before submitting the check")
                form = parse(ScoreInput, args[1] if len(args) > 1 else {})
                if set(form.criteria) != CRITERIA or any(isinstance(s, bool) or s < 1 or s > 5 for s in form.criteria.values()):
                    raise HTTPException(422, "Score all four quality criteria from 1 to 5")
                if form.photo:
                    raise HTTPException(422, "Photo uploads are not configured. Submit without claiming an attachment")
                db.execute(text("insert into evaluations(evaluator_id,batch_id,rating,comments,created_at) values(:evaluator,:batch,:rating,:comments,:at)"), {"evaluator": user.id, "batch": row.batch_id, "rating": form.rating, "comments": form.observations + (f"\nDiscrepancy: {form.discrepancy}" if form.discrepancy else ""), "at": now()})
                data.update(form.model_dump(), completedAt=iso(now()), photoAttached=False)
                row.status = "completed"
            row.payload = data
            target = row.id
        elif action in {"setUserStatus", "setUserRole"}:
            require(user, "admin")
            # Serialize administrator changes, then recheck the actor after any wait.
            # Two administrators must not be able to demote each other concurrently.
            db.scalars(select(Admin).where(Admin.is_active.is_(True)).order_by(Admin.id).with_for_update()).all()
            db.scalars(select(User).where(User.role.in_(["admin", "superadmin"]), User.is_active.is_(True)).order_by(User.id).with_for_update()).all()
            db.refresh(user)
            require(user, "admin")
            target_user = db.scalar(select(User).where(User.id == integer(args, 0)).with_for_update())
            if not target_user:
                raise HTTPException(404, "Account not found")
            if not is_admin_record(user) and target_user.id == user.id:
                raise HTTPException(409, "Ask another administrator to change your own account access")
            if action == "setUserRole":
                new_role = string(args, 1)
                if new_role not in {"operator", "evaluator"}:
                    raise HTTPException(422, "Administrators are managed in the dedicated admins table; choose operator or evaluator")
                if target_user.role == "pending":
                    raise HTTPException(409, "Review the pending application before assigning a staff role")
                if target_user.role == "evaluator" and new_role != "evaluator":
                    revoke(db, target_user)
                previous = target_user.role
                target_user.role = new_role
                target = f"Account {target_user.id}: role {previous} -> {new_role}"
            else:
                status = string(args, 1)
                if status not in {"active", "deactivated", "suspended", "archived"}:
                    raise HTTPException(422, "Approve pending applications from the review page")
                if target_user.role == "evaluator" and status != "active":
                    revoke(db, target_user)
                target_user.is_active = status == "active"
                note = string(args, 2, 0 if status == "active" else 5, 1000)
                db.add(WorkflowRecord(kind="account", owner_id=target_user.id, status=status, payload={"statusNote": note, "by": user.display_name}))
                target = f"Account {target_user.id}: {status} ({note[:180]})"
        elif action == "applyForRole":
            require(user, "pending", "operator", "evaluator")
            db.scalar(select(User).where(User.id == user.id).with_for_update())
            requested = string(args, 0)
            if requested not in {"operator", "evaluator"} or role(user) != "pending":
                raise HTTPException(403, "Only pending staff may apply for a grower or evaluator role")
            if db.scalar(select(WorkflowRecord.id).where(WorkflowRecord.kind == "application", WorkflowRecord.owner_id == user.id, WorkflowRecord.status == "pending")):
                raise HTTPException(409, "Your application is already awaiting review")
            proof = string(args, 1, 4, 240)
            row = add(db, "application", user, "pending", {"role": requested, "proof": proof, "org": user.organization, "city": string(args, 2, 1, 120)})
            target = result_id = row.id
        elif action == "reviewApplication":
            require(user, "admin")
            row = record(db, string(args, 0), "application")
            if row.status != "pending":
                raise HTTPException(409, "This application has already been reviewed")
            decision = string(args, 1)
            if decision not in {"approved", "rejected"}:
                raise HTTPException(422, "Choose approve or reject")
            applicant = db.scalar(select(User).where(User.id == row.owner_id).with_for_update())
            if not applicant or applicant.role != "pending" or not applicant.is_active:
                raise HTTPException(409, "The applicant's account changed. Refresh before reviewing")
            data = dict(row.payload)
            reason = string(args, 2, 5, 1000) if decision == "rejected" else "Approved after review"
            if decision == "approved":
                if data["role"] == "operator":
                    serial = data["proof"].strip().upper()
                    if not 4 <= len(serial) <= 64:
                        raise HTTPException(422, "Check the controller serial before approving")
                    assigned = db.scalar(select(Device).where(func.upper(Device.serial_number) == serial).with_for_update())
                    if assigned and assigned.owner_id != applicant.id:
                        raise HTTPException(409, "This controller is already assigned to another grower")
                    if not assigned:
                        db.add(Device(owner_id=applicant.id, name=f"{applicant.organization or applicant.display_name} chamber", serial_number=serial, status="offline", granted_at=now(), requires_serial_number=True, **grant_actor_kwargs(user)))
                applicant.role = data["role"]
            row.status = decision
            data.update(reviewedBy=user.display_name, reviewedAt=iso(now()), reason=reason)
            row.payload = data
            target = row.id
        elif action == "requestNameChange":
            db.scalar(select(User).where(User.id == user.id).with_for_update())
            if db.scalar(select(WorkflowRecord.id).where(WorkflowRecord.kind == "name", WorkflowRecord.owner_id == user.id, WorkflowRecord.status == "pending")):
                raise HTTPException(409, "Your previous correction is still awaiting review")
            row = add(db, "name", user, "pending", {"current": user.display_name, "requested": string(args, 0, 3, 160), "reason": string(args, 1, 10, 1000)})
            target = result_id = row.id
        elif action == "reviewNameRequest":
            require(user, "admin")
            row = record(db, string(args, 0), "name")
            decision = string(args, 1)
            if row.status != "pending" or decision not in {"approved", "rejected"}:
                raise HTTPException(409, "This correction cannot be reviewed again")
            if decision == "approved":
                applicant = db.get(User, row.owner_id)
                applicant.display_name = row.payload["requested"]
                parts = applicant.display_name.split(" ", 1)
                applicant.first_name, applicant.last_name = parts[0], parts[1] if len(parts) > 1 else ""
            row.status = decision
            row.payload = {**row.payload, "reviewedBy": user.display_name, "reviewedAt": iso(now())}
            target = row.id
        elif action in {"createTicket", "submitAppeal"}:
            require(user, "operator", "evaluator", "admin")
            data = {"replies": []}
            if action == "submitAppeal":
                report = record(db, string(args, 0), "report")
                if report.owner_id != user.id or report.status != "resolved":
                    raise HTTPException(404, "Report not found")
                appeal_type = string(args, 1)
                if appeal_type not in {"fixed", "disagree"}:
                    raise HTTPException(422, "Choose your reason for appealing")
                data.update(kind="appeal", subject=f"Appeal for report {report.id}", message=string(args, 2, 10, 2000), reportId=report.id, appealType=appeal_type)
            else:
                data.update(kind="support", subject=string(args, 0, 3, 160), message=string(args, 1, 10, 2000), category=string(args, 2, 0, 100) if len(args) > 2 else "General")
            row = add(db, "ticket", user, "open", data)
            target = result_id = row.id
        elif action in {"replyTicket", "closeTicket", "decideAppeal"}:
            row = record(db, string(args, 0), "ticket")
            if role(user) != "admin" and row.owner_id != user.id:
                raise HTTPException(404, "Request not found")
            if row.status == "closed":
                raise HTTPException(409, "This request is already closed")
            data = dict(row.payload)
            if action != "replyTicket":
                require(user, "admin")
            message = string(args, 2 if action == "decideAppeal" else 1, 2, 2000)
            replies = list(data.get("replies", []))
            if len(replies) >= 100:
                raise HTTPException(409, "This conversation reached its reply limit")
            replies.append({"id": str(uuid4()), "by": user.display_name, "role": "admin" if role(user) == "admin" else "user", "text": message, "at": iso(now())})
            data["replies"] = replies
            row.status = "answered" if role(user) == "admin" else "open"
            if action in {"closeTicket", "decideAppeal"}:
                row.status = "closed"
                data.update(resolution=message, closedAt=iso(now()))
            if action == "decideAppeal":
                decision = string(args, 1)
                if data.get("kind") != "appeal" or decision not in {"reinstate", "uphold"}:
                    raise HTTPException(422, "Choose a valid appeal decision")
                if decision == "reinstate":
                    listing = db.scalar(select(StoreListing).where(StoreListing.owner_id == row.owner_id).with_for_update())
                    if listing:
                        reinstate_after_review(db, listing, user, data.get("reportId"))
                        db.add(StoreModeration(store_id=listing.id, moderation="visible", reason=message[:500], **audit_actor_kwargs(user)))
                data["outcome"] = "reinstated" if decision == "reinstate" else "upheld"
            row.payload = data
            target = row.id
        elif action in {"moderateReport", "reinstateListing"}:
            require(user, "admin")
            if action == "moderateReport":
                report = record(db, string(args, 0), "report")
                if report.status != "open":
                    raise HTTPException(409, "This report has already been reviewed")
                choice = string(args, 1)
                labels = {"dismiss": "Dismissed — no violation found", "warn": "Warning issued to operator", "hide": "Listing hidden after review", "suspend": "Operator account suspended"}
                if choice not in labels:
                    raise HTTPException(422, "Choose a moderation decision")
                listing = db.scalar(select(StoreListing).where(StoreListing.id == report.payload["storeId"]).with_for_update())
                if not listing:
                    raise HTTPException(404, "Store not found")
                report.status = "dismissed" if choice == "dismiss" else "resolved"
                report.payload = {**report.payload, "action": labels[choice], "reviewedAt": iso(now()), "reviewedBy": user.display_name}
                if choice in {"hide", "suspend"}:
                    listing.moderation = "hidden"
                if choice == "suspend":
                    subject = db.get(User, listing.owner_id)
                    if subject.role != "operator":
                        raise HTTPException(409, "The account's role changed. Review account access before suspending it")
                    subject.is_active = False
                    db.add(WorkflowRecord(kind="account", owner_id=listing.owner_id, status="suspended", payload={"statusNote": "Suspended after listing moderation", "reportId": report.id, "by": user.display_name}))
                target = report.id
            else:
                listing = db.scalar(select(StoreListing).where(StoreListing.owner_id == integer(args, 0)).with_for_update())
                if not listing:
                    raise HTTPException(404, "Store not found")
                reinstate_after_review(db, listing, user)
                target = listing.id
            listing.updated_at = now()
            db.add(StoreModeration(store_id=listing.id, moderation=listing.moderation, reason=f"Administrative {action}: {target}"[:500], **audit_actor_kwargs(user)))
        elif action in {"ackAlert", "resolveAlert"}:
            require(user, "operator")
            alert = db.scalar(select(Alert).where(Alert.id == integer(args, 0), Alert.owner_id == user.id).with_for_update())
            if not alert:
                raise HTTPException(404, "Alert not found")
            if alert.status == "resolved":
                raise HTTPException(409, "This alert is already resolved")
            note = string(args, 1, 0 if action == "ackAlert" else 5, 2000)
            alert.status = "acknowledged" if action == "ackAlert" else "resolved"
            data = {"alertId": str(alert.id)}
            data.update({"ackBy": user.display_name, "ackAt": iso(now()), "ackNote": note} if action == "ackAlert" else {"resolvedAt": iso(now()), "resolution": note})
            row = add(db, "alert", user, alert.status, data)
            target = str(alert.id)
        elif action in {"saveProfileDraft", "approveProfile"}:
            require(user, "admin")
            profiles = db.scalars(select(WorkflowRecord).where(WorkflowRecord.kind == "profile").order_by(WorkflowRecord.id).with_for_update()).all()
            if action == "saveProfileDraft":
                form = parse(ProfileInput, args[1] if len(args) > 1 else {})
                if set(form.ranges) != {"airTemp", "humidity", "waterTemp", "light"} or any(len(bounds) != 2 or not all(math.isfinite(n) for n in bounds) or bounds[0] >= bounds[1] for bounds in form.ranges.values()):
                    raise HTTPException(422, "Enter a lower and upper bound for each condition")
                data = {**form.model_dump(), "updatedAt": iso(now()), "updatedBy": user.display_name}
                draft = next((p for p in profiles if p.status == "draft"), None)
                if draft:
                    data["version"] = draft.payload["version"]
                    draft.payload = data
                    row = draft
                else:
                    data["version"] = str(len(profiles) + 1)
                    row = add(db, "profile", user, "draft", data)
            else:
                row = next((p for p in profiles if p.id == string(args, 0)), None)
                if not row or row.status != "draft":
                    raise HTTPException(409, "Choose a current draft to approve")
                for p in profiles:
                    if p.status == "approved":
                        p.status = "retired"
                db.flush()
                row.status = "approved"
                row.payload = {**row.payload, "updatedAt": iso(now()), "updatedBy": user.display_name}
            target = result_id = row.id
        elif action == "recordTankEvent":
            require(user, "operator")
            tank = string(args, 0)
            if tank not in {"freshTank", "wasteTank"}:
                raise HTTPException(422, "Choose a tank")
            device = db.scalar(select(Device).where(Device.owner_id == user.id, Device.is_demo.is_(False)).order_by(Device.id))
            if not device:
                raise HTTPException(409, "Connect your chamber first")
            row = add(db, "maintenance", user, "closed", {"componentId": tank, "chamberId": str(device.id), "kind": "record", "issue": "Operator reported a clean-water refill" if tank == "freshTank" else "Operator reported emptying used water", "priority": "low", "by": user.display_name})
            target = row.id
        elif action in {"addMaintenance", "closeMaintenance"}:
            require(user, "operator")
            if action == "addMaintenance":
                form = args[0] if args and isinstance(args[0], dict) else {}
                device = db.scalar(select(Device).where(Device.owner_id == user.id, Device.is_demo.is_(False)).order_by(Device.id))
                if not device:
                    raise HTTPException(409, "Connect a chamber before recording maintenance")
                if "chamberId" in form:
                    device = db.scalar(select(Device).where(Device.id == integer([form["chamberId"]], 0),
                        Device.owner_id == user.id, Device.is_demo.is_(False)))
                    if not device:
                        raise HTTPException(404, "Chamber not found")
                kind = form.get("kind")
                priority = form.get("priority")
                issue = form.get("issue")
                if kind not in ("request", "record") or priority not in ("low", "medium", "high") or not isinstance(issue, str) or not 10 <= len(issue.strip()) <= 2000:
                    raise HTTPException(422, "Check the maintenance details")
                if form.get("photo"):
                    raise HTTPException(422, "Photo uploads are not configured. Submit without claiming an attachment")
                row = add(db, "maintenance", user, "open" if kind == "request" else "closed", {"componentId": str(form.get("componentId", ""))[:100], "chamberId": str(device.id), "kind": kind, "issue": issue, "priority": priority, "by": user.display_name, "photo": False})
            else:
                row = record(db, string(args, 0), "maintenance")
                if row.owner_id != user.id:
                    raise HTTPException(404, "Maintenance record not found")
                row.status = "closed"
            target = row.id
        elif action == "recordSnapshot":
            require(user, "admin")
            target = "Workspace record export requested; not a database backup"
        else:
            raise HTTPException(501, "This service is not configured. No changes were made")
        if action == "requestEvaluation":
            notify(db, [assignee] if assignee else reviewers(db, user.id), "evaluation",
                   "Sample ready for review", "Open your requests to review the available checks.", "evaluations")
        elif action in {"claimEvaluation", "submitEvaluation"}:
            notify(db, [row.owner_id], "evaluation", "Quality check updated",
                   "Your sample has been rated." if row.status == "completed" else "An evaluator has taken your request.", "evaluations")
        elif action in {"reviewApplication", "reviewNameRequest"}:
            notify(db, [row.owner_id], "account", "Request reviewed", f"Your request was {row.status}.", "profile")
        elif action in {"applyForRole", "requestNameChange"}:
            page = "accounts" if action == "requestNameChange" else "verification" if requested == "operator" else "accreditation"
            notify(db, administrators(db), "account", "Review requested", "A staff request is awaiting a decision.", page)
        elif action in {"createTicket", "submitAppeal", "replyTicket", "closeTicket", "decideAppeal"}:
            staff_reply = role(user) == "admin"
            notify(db, [row.owner_id] if staff_reply else administrators(db), "system", "Support request updated",
                   "Open the conversation to see the latest update.", "help" if staff_reply else "support")
        elif action in {"moderateReport", "reinstateListing"}:
            notify(db, [listing.owner_id], "report", "Store review updated", "Check your store details for the latest decision.", "listing")
        audit(db, user, action, target)
        if commit:
            db.commit()
        return {"ok": True, "id": result_id, "message": "Saved to the workspace record. No equipment command was sent."}
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(409, "This record changed while you were editing. Refresh and try again") from error
    except HTTPException:
        db.rollback()
        raise


class PublicReportInput(Form):
    storeId: str = Field(min_length=1, max_length=36)
    reason: str = Field(min_length=3, max_length=120)
    details: str = Field(min_length=15, max_length=500)
    source: str = Field(pattern="^(web|mobile)$")



@router.post("/public-report", status_code=201)
def public_report(body: PublicReportInput, request: Request, db: Session = Depends(get_db)):
    """Submit a buyer's report about a currently published grower store.

    Stores that are hidden, unpublished or owned by inactive users return 404.
    A shared, rolling 15-minute window allows five attempts per sender.
    Returns only a receipt, without sender identity, store owner ID or private
    account fields. It does not send an email or decide a moderation outcome.
    """
    save_public_report(body, request, db)
    return {"ok": True, "message": "Your report was saved for administrator review."}


def check_report_limit(request, db):
    host = request.client.host if request.client else "unknown"
    sender = sha256(host.encode()).hexdigest()
    if db.get_bind().dialect.name == "postgresql":
        db.execute(text("select pg_advisory_xact_lock(hashtextextended(:sender, 0))"), {"sender": sender})
    cutoff = now() - timedelta(minutes=15)
    db.execute(delete(ReportAttempt).where(ReportAttempt.created_at <= cutoff))
    if db.scalar(select(func.count()).select_from(ReportAttempt).where(ReportAttempt.sender == sender)) >= 5:
        raise HTTPException(429, "Please wait before sending another report", headers={"Retry-After": "900"})
    db.add(ReportAttempt(sender=sender, created_at=now()))
    db.commit()


def save_public_report(body, request, db, *, commit=True):
    if commit:
        check_report_limit(request, db)
    listing = db.scalar(select(StoreListing).join(User, StoreListing.owner_id == User.id).where(StoreListing.id == body.storeId, StoreListing.published.is_(True), StoreListing.moderation == "visible", User.is_active.is_(True), User.role == "operator"))
    if not listing:
        raise HTTPException(404, "Published store not found")
    row = WorkflowRecord(kind="report", owner_id=listing.owner_id, status="open", payload={"storeId": listing.id, "reason": body.reason, "details": body.details, "source": body.source})
    db.add(row)
    notify(db, administrators(db), "report", "New store report", "Review the report in moderation.", "moderation")
    db.flush()
    if commit:
        db.commit()
    return row.id
