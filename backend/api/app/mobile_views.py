"""Bounded, owner-scoped mobile views. Only return fields shown by the app."""

from datetime import timedelta, timezone

from sqlalchemy import or_, select, text, bindparam, func
from fastapi import HTTPException

from app import workflows as work
from app.config import settings
from app.models import (
    ActivityLog,
    Alert,
    AlertReceipt,
    Batch,
    Device,
    DeviceLiveState,
    User,
    WorkflowRecord as Record,
    WorkspaceNotice as Notice,
)


def stamp(dt):
    return dt.replace(tzinfo=timezone.utc) if dt and dt.tzinfo is None else dt


def prefs(db, user):
    row = (
        db.execute(
            text(
                "select alerts_enabled, harvest_enabled, email_summaries_enabled "
                "from notification_preferences where user_id=:id"
            ),
            {"id": user.id},
        )
        .mappings()
        .first()
    )
    return (
        {k: bool(v) for k, v in row.items()}
        if row
        else dict(
            alerts_enabled=True, harvest_enabled=True, email_summaries_enabled=False
        )
    )


def scope(db, user):
    if work.role(user) == "operator":
        return [user.id]
    return list(
        db.scalars(
            select(User.id).where(
                User.id.in_(work.owners(db, user)),
                User.role == "operator",
                User.is_active.is_(True),
            )
        )
    )


def inbox(db, user, unread=False):
    messages = select(Notice).where(Notice.recipient_id == user.id)
    received = AlertReceipt.alert_id.is_not(None)
    events = (
        select(Alert, received)
        .outerjoin(
            AlertReceipt,
            (AlertReceipt.alert_id == Alert.id)
            & (AlertReceipt.recipient_id == user.id),
        )
        .where(Alert.owner_id.in_(scope(db, user)), Alert.status != "resolved")
    )
    if unread:
        messages = messages.where(Notice.read_at.is_(None))
        events = events.where(~received)
    rows = [
        dict(
            id=n.id,
            kind=n.kind,
            title=n.title,
            body=n.body,
            at=stamp(n.created_at),
            read=n.read_at is not None,
        )
        for n in db.scalars(messages.order_by(Notice.created_at.desc()).limit(200))
    ]
    rows.extend(
        dict(
            id=f"alert:{a.id}",
            kind="alert",
            title=a.title,
            body=a.message,
            at=stamp(a.created_at),
            read=seen,
        )
        for a, seen in db.execute(events.order_by(Alert.created_at.desc()).limit(200))
    )
    return sorted(rows, key=lambda n: n["at"], reverse=True)


def unread_count(db, user):
    choices = prefs(db, user)
    notices = select(func.count(Notice.id)).where(
        Notice.recipient_id == user.id, Notice.read_at.is_(None)
    )
    if not choices["harvest_enabled"]:
        notices = notices.where(Notice.kind != "harvest")
    if not choices["alerts_enabled"]:
        return db.scalar(notices.where(Notice.kind != "alert"))
    alerts = select(func.count(Alert.id)).where(
        Alert.owner_id.in_(scope(db, user)),
        Alert.status != "resolved",
        ~select(AlertReceipt.alert_id)
        .where(AlertReceipt.recipient_id == user.id, AlertReceipt.alert_id == Alert.id)
        .exists(),
    )
    return db.scalar(notices) + db.scalar(alerts)


def session_view(db, user):
    application = db.scalar(
        select(Record)
        .where(
            Record.kind == "application",
            Record.owner_id == user.id,
            Record.status == "approved",
        )
        .order_by(Record.created_at.desc())
    )
    data = application.payload if application else {}
    devices = db.scalars(
        select(Device)
        .where(Device.owner_id == user.id, Device.is_demo.is_(False))
        .order_by(Device.id)
    ).all()
    scores = select(Record).where(
        Record.kind == "quality",
        Record.status == "completed",
        Record.owner_id.in_(scope(db, user)),
    )
    if user.role == "evaluator":
        scores = scores.where(Record.assignee_id == user.id)
    ratings = [
        r.payload["rating"] for r in db.scalars(scores) if r.payload.get("rating")
    ]
    return dict(
        id=user.id,
        role=user.role,
        display_name=user.display_name,
        organization=user.organization,
        email=user.email,
        phone=user.phone,
        phone_verified=bool(user.phone_verified_at),
        email_verified=True,
        city=data.get("city"),
        created_at=stamp(user.created_at),
        credential=data.get("proof") if user.role == "evaluator" else None,
        chambers=[
            dict(id=d.id, name=d.name, serial_number=d.serial_number, status=d.status)
            for d in devices
        ],
        preferences=prefs(db, user),
        rating_count=len(ratings),
        rating_average=round(sum(ratings) / len(ratings), 1) if ratings else None,
        unread_count=unread_count(db, user),
    )


def chamber(device, state):
    current = work.now()
    if state and state.owner_id != device.owner_id:
        state = None
    packet = state.latest if state else {}
    age = (current - stamp(state.received_at)).total_seconds() if state else None
    seen = (
        (current - stamp(device.last_seen_at)).total_seconds()
        if device.last_seen_at
        else None
    )
    live = (
        device.status == "online"
        and bool(packet)
        and all(
            v is not None and 0 <= v <= settings.mqtt_stale_seconds for v in (age, seen)
        )
    )
    sensors = (
        packet.get("sensor_status") in ("OK", "NORMAL")
        if packet.get("sensor_status")
        else None
    )
    fields = (
        "temperature_c",
        "humidity_percent",
        "water_temperature_c",
        "light_lux",
        "water_level_percent",
        "wastewater_level_percent",
        "flow_lpm",
        "tray_weights_kg",
        "voltage",
        "sd_ok",
        "sensor_status",
        "pump_active",
        "valve_active",
        "actuator_command_state",
    )
    parts = {
        "Controller": live,
        "Storage": packet.get("sd_ok") if live else None,
        "Sensors": sensors if live else None,
    }
    return dict(
        id=device.id,
        name=device.name,
        owner_id=device.owner_id,
        serial_number=device.serial_number,
        status=device.status,
        latest={k: packet.get(k) for k in fields},
        online=live,
        received_at=stamp(state.received_at) if state else None,
        stale_seconds=settings.mqtt_stale_seconds,
        parts=parts,
        healthy_count=sum(v is True for v in parts.values()),
        reported_count=sum(v is not None for v in parts.values()),
    )


def machine(db, owners):
    pairs = db.execute(
        select(Device, DeviceLiveState)
        .outerjoin(DeviceLiveState, DeviceLiveState.device_id == Device.id)
        .where(Device.owner_id.in_(owners), Device.is_demo.is_(False))
        .order_by(Device.id)
    )
    chambers = [chamber(d, s) for d, s in pairs]
    alerts = [
        dict(
            id=a.id,
            device_id=a.device_id,
            batch_id=a.batch_id,
            title=a.title,
            message=a.message,
            status=a.status,
            severity=a.severity,
            category=a.category,
            created_at=stamp(a.created_at),
            recommended_action=a.recommended_action,
        )
        for a in db.scalars(
            select(Alert)
            .where(Alert.owner_id.in_(owners))
            .order_by((Alert.status == "resolved"), Alert.created_at.desc())
            .limit(150)
        )
    ]
    repairs = [
        dict(
            id=r.id,
            status=r.status,
            at=stamp(r.created_at),
            **{
                k: r.payload.get(k)
                for k in ("kind", "issue", "priority", "componentId", "chamberId")
            },
        )
        for r in db.scalars(
            select(Record)
            .where(Record.kind == "maintenance", Record.owner_id.in_(owners))
            .order_by(Record.created_at.desc())
            .limit(50)
        )
    ]
    return dict(
        chambers=chambers, alerts=alerts, maintenance=repairs, synced_at=work.now()
    )


def records(db, owners, statement, **params):
    if not owners:
        return []
    query = text(statement).bindparams(bindparam("owners", expanding=True))
    return [
        dict(r) for r in db.execute(query, dict(owners=owners, **params)).mappings()
    ]


def history(db, user, before=None):
    q = select(ActivityLog).where(
        ActivityLog.owner_id == user.id, ActivityLog.is_demo.is_(False)
    )
    if before:
        q = q.where(ActivityLog.id < before)
    rows = list(db.scalars(q.order_by(ActivityLog.id.desc()).limit(41)))
    return dict(
        items=[
            dict(id=r.id, action=r.action, resource=r.resource, at=stamp(r.created_at))
            for r in rows[:40]
        ],
        next_cursor=rows[39].id if len(rows) > 40 else None,
    )


def checks(db, user, owners, batch_id=None):
    q = (
        select(Record, Batch.code, User.display_name, User.organization)
        .join(Batch, Batch.id == Record.batch_id)
        .join(User, User.id == Batch.owner_id)
        .where(
            Record.owner_id.in_(owners),
            Record.kind == "quality",
            Batch.owner_id == Record.owner_id,
            Batch.is_demo.is_(False),
        )
    )
    if user.role == "evaluator":
        q = q.where(
            or_(
                Record.assignee_id == user.id,
                (Record.assignee_id.is_(None)) & (Record.status == "pending"),
            )
        )
    if batch_id:
        q = q.where(Record.batch_id == batch_id)
    return [
        dict(
            id=r.id,
            batchId=r.batch_id,
            code=code,
            operatorId=r.owner_id,
            evaluatorId=r.assignee_id,
            grower=name,
            organization=org,
            status=r.status,
            requestedAt=stamp(r.created_at),
            **{
                k: r.payload.get(k)
                for k in (
                    "notes",
                    "handoff",
                    "rating",
                    "criteria",
                    "observations",
                    "discrepancy",
                    "completedAt",
                    "claimedAt",
                )
            },
        )
        for r, code, name, org in db.execute(q.order_by(Record.created_at, Record.id))
    ]


def batches(db, owners, *, batch_id=None, query="", status=None, offset=0, limit=100):
    q = (
        select(Batch, Record)
        .outerjoin(
            Record,
            (Record.batch_id == Batch.id)
            & (Record.owner_id == Batch.owner_id)
            & (Record.kind == "batch"),
        )
        .where(Batch.owner_id.in_(owners), Batch.is_demo.is_(False))
    )
    if batch_id:
        q = q.where(Batch.id == batch_id)
    if query:
        q = q.where(
            or_(
                Batch.code.icontains(query, autoescape=True),
                Batch.seed_type.icontains(query, autoescape=True),
            )
        )
    if status:
        q = q.where(or_(Batch.stage == status, Batch.status == status))
    results = []
    for b, detail in db.execute(
        q.order_by(
            (Batch.status == "active").desc(), Batch.started_at.desc(), Batch.id.desc()
        )
        .offset(offset)
        .limit(limit + 1)
    ):
        data = detail.payload if detail else {}
        results.append(
            dict(
                id=b.id,
                code=b.code,
                owner_id=b.owner_id,
                stage=b.stage,
                status=b.status,
                seed_type=b.seed_type,
                notes=b.notes,
                started_at=stamp(b.started_at),
                target_harvest_at=stamp(b.target_harvest_at),
                seed_weight_grams=b.seed_weight_grams,
                tray_id=b.tray_id,
                details={
                    k: data.get(k)
                    for k in (
                        "tray",
                        "chamberId",
                        "seedLot",
                        "profileId",
                        "harvest",
                        "operatorNotes",
                        "sanitation",
                        "closedReason",
                        "growingAt",
                        "readyAt",
                    )
                },
            )
        )
    positions = {
        t["id"]: t
        for t in records(
            db,
            owners,
            "select id,position,device_id from trays where owner_id in :owners",
        )
    }
    for row in results:
        tray = positions.get(row["tray_id"])
        if tray:
            row["details"].update(
                tray=tray["position"], chamberId=str(tray["device_id"])
            )
    return dict(batches=results[:limit], has_more=len(results) > limit)


def batch_view(db, user, batch_id):
    owners = scope(db, user)
    rows = batches(db, owners, batch_id=batch_id)["batches"]
    if not rows:
        raise HTTPException(404, "Batch not available")
    batch = rows[0]
    actions = []
    if user.role == "operator":
        if batch["status"] == "active":
            actions.append(
                {
                    "soaking": "beginGrowing",
                    "growing": "markReady",
                    "ready": "recordHarvest",
                    "harvested": "recordSanitation",
                }.get(batch["stage"])
            )
        actions.append("addBatchNote")
        if batch["stage"] in ("ready", "harvested"):
            actions.append("requestEvaluation")
    return dict(
        batch=batch,
        allowed_actions=[v for v in actions if v],
        evaluations=checks(db, user, owners, batch_id),
        evidence=records(
            db,
            owners,
            "select title,result,recorded_at,category,notes from evidence_records where owner_id in :owners and batch_id=:bid and not is_demo order by recorded_at desc limit 50",
            bid=batch_id,
        ),
        watering=records(
            db,
            owners,
            "select occurred_at,volume_ml,device_id from watering_events where owner_id in :owners and batch_id=:bid and not is_demo order by occurred_at desc limit 50",
            bid=batch_id,
        ),
    )


def workspace(db, user, **filters):
    owners = scope(db, user)
    data = machine(db, owners)
    data.update(batches(db, owners, **filters))
    ratings = checks(db, user, owners)
    data.update(evaluations=ratings, unread_count=unread_count(db, user))
    if user.role == "evaluator":
        pending = [r for r in ratings if r["status"] in ("pending", "in_progress")]
        rated = sorted(
            [r for r in ratings if r["status"] == "completed"],
            key=lambda r: r["completedAt"] or "",
            reverse=True,
        )
        cutoff = (work.now() - timedelta(days=30)).isoformat()
        data.update(
            new=sum(r["status"] == "pending" for r in pending),
            checking=sum(r["status"] == "in_progress" for r in pending),
            rated_30d=sum((r["completedAt"] or "") >= cutoff for r in rated),
            next_up=next(iter(pending), None),
            also_waiting=pending[1:4],
            recently_rated=rated[:5],
        )
        return data
    events = records(
        db,
        owners,
        "select device_id,batch_id,occurred_at,volume_ml,duration_seconds from watering_events "
        "where owner_id in :owners and not is_demo and occurred_at>=:start order by occurred_at desc",
        start=work.now() - timedelta(days=8),
    )
    upcoming = records(
        db,
        owners,
        "select device_id,next_run_at,duration_seconds from irrigation_schedules "
        "where owner_id in :owners and enabled and not is_demo and next_run_at>=:now order by next_run_at limit 50",
        now=work.now(),
    )
    people = [
        dict(id=p.id, name=p.display_name, org=p.organization)
        for p in db.scalars(
            select(User).where(
                User.role == "evaluator",
                User.is_active.is_(True),
                User.id.in_(list(work.reviewers(db, user.id))),
            )
        )
    ]
    profiles = [
        dict(id=p.id, name=p.payload.get("name"), growDays=p.payload.get("growDays"))
        for p in db.scalars(
            select(Record).where(Record.kind == "profile", Record.status == "approved")
        )
    ]
    # A filtered or paged batch list cannot establish whether a tray is free.
    active = data["batches"]
    if data["has_more"] or any(filters.get(k) for k in ("query", "status", "offset")):
        active = batches(
            db, owners, status="active", limit=max(100, 3 * len(data["chambers"]))
        )["batches"]
    occupied = {
        (b["details"]["chamberId"], b["details"]["tray"]): b
        for b in active
        if b["status"] == "active"
    }
    slots = [
        dict(
            chamber_id=c["id"],
            position=i,
            batch=occupied.get((str(c["id"]), i)),
        )
        for c in data["chambers"]
        for i in range(1, 4)
    ]
    data.update(
        slots=slots,
        watering=events,
        schedules=upcoming,
        profiles=profiles,
        people=people,
    )
    return data
