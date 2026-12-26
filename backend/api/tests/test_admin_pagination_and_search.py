"""Tests for Phase 3 scalable Admin Console APIs (offset/cursor pagination, N+1 ceiling, unified search, bulk ack)."""

from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.auth import get_current_admin
from app.db import Base, get_db
from app.main import app
from app.models import ActivityLog, Admin, Alert, Device, EvaluatorAccess, User


@pytest.fixture
def db_session():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        yield db


@pytest.fixture
def client(db_session):
    def _override_db():
        yield db_session

    app.dependency_overrides[get_db] = _override_db
    try:
        with TestClient(app) as tc:
            yield tc
    finally:
        app.dependency_overrides.clear()


def _seed_admin(db_session, *, email="admin.scale@example.com", level="superadmin") -> Admin:
    admin = Admin(
        auth_user_id=f"admin-auth-{email}",
        email=email,
        display_name="Scale Admin",
        first_name="Scale",
        last_name="Admin",
        admin_level=level,
        is_active=True,
        mfa_enrolled_at=datetime.now(timezone.utc),
    )
    db_session.add(admin)
    db_session.commit()
    db_session.refresh(admin)
    return admin


def test_admin_accounts_paginated_keyword_filter_and_zero_n_plus_one(client: TestClient, db_session):
    admin = _seed_admin(db_session)
    app.dependency_overrides[get_current_admin] = lambda: admin

    eval_user = User(
        google_subject="sub-eval-scale",
        email="evaluator@ucc.edu.ph",
        display_name="Dr. Eval",
        organization="UCC Lab",
        role="evaluator",
        is_active=True,
    )
    db_session.add(eval_user)
    db_session.flush()

    created_ops = []
    for idx in range(15):
        u = User(
            google_subject=f"sub-op-{idx}",
            email=f"grower{idx}@farm.ph",
            display_name=f"Grower {idx:02d}",
            organization="Caloocan Greens" if idx % 2 == 0 else "Bulacan Sprouts",
            role="operator",
            is_active=(idx % 5 != 0),
        )
        db_session.add(u)
        created_ops.append(u)
    db_session.flush()

    for idx, op in enumerate(created_ops[:10]):
        db_session.add(
            Device(
                owner_id=op.id,
                name=f"Chamber {idx:02d}",
                serial_number=f"ESP32-SCALE-{idx:02d}",
                status="online",
                last_seen_at=datetime.now(timezone.utc),
            )
        )
        db_session.add(
            EvaluatorAccess(
                owner_id=op.id,
                evaluator_id=eval_user.id,
                evaluator_email=eval_user.email,
            )
        )
    db_session.commit()

    # Count SQL statements executed during paginated fetch to prove zero N+1
    queries: list[str] = []
    engine = db_session.get_bind()

    def _before_cursor_execute(_conn, _cursor, statement, _parameters, _context, _executemany):
        queries.append(statement)

    event.listen(engine, "before_cursor_execute", _before_cursor_execute)
    try:
        res = client.get("/api/v1/admin/accounts?page=1&limit=10&q=role:grower%20paired:yes")
    finally:
        event.remove(engine, "before_cursor_execute", _before_cursor_execute)

    assert res.status_code == 200
    body = res.json()
    assert body["pagination"]["total"] == 10
    assert body["pagination"]["page"] == 1
    assert body["pagination"]["limit"] == 10
    assert body["pagination"]["has_next"] is False
    assert len(body["items"]) == 10
    assert body["items"][0]["granted_serial_count"] == 1
    assert body["items"][0]["evaluator_grant_count"] == 1
    assert body["facets"]["role"]["operator"] == 15
    assert body["facets"]["role"]["evaluator"] == 1
    # Flat query ceiling (count + page + devices + grants + eval users + 2 facet queries <= 9)
    assert len(queries) <= 9, f"Expected batched SQL (<=9 queries), saw {len(queries)}"

    # Test negation and free-text search
    res_filtered = client.get("/api/v1/admin/accounts?q=Caloocan%20-status:inactive&limit=5&page=1")
    assert res_filtered.status_code == 200
    f_body = res_filtered.json()
    assert all(item["is_active"] is True for item in f_body["items"])
    assert all("caloocan" in item["organization"].lower() for item in f_body["items"])


def test_admin_chambers_exception_first_triage_and_facets(client: TestClient, db_session):
    admin = _seed_admin(db_session, email="admin.fleet@example.com")
    app.dependency_overrides[get_current_admin] = lambda: admin

    op = User(
        google_subject="sub-fleet-op",
        email="fleet@farm.ph",
        display_name="Fleet Grower",
        organization="North Sprouts",
        role="operator",
        is_active=True,
    )
    db_session.add(op)
    db_session.flush()

    now = datetime.now(timezone.utc)
    d_live = Device(owner_id=op.id, name="Live Unit", serial_number="ESP32-LIVE-01", status="online", last_seen_at=now)
    d_delayed = Device(owner_id=op.id, name="Delayed Unit", serial_number="ESP32-DEL-02", status="online", last_seen_at=now - timedelta(minutes=45))
    d_offline = Device(owner_id=op.id, name="Offline Unit", serial_number="ESP32-OFF-03", status="offline", last_seen_at=now - timedelta(hours=5))
    d_unpaired = Device(owner_id=op.id, name="New Unit", serial_number="ESP32-NEW-04", status="pending", last_seen_at=None)
    db_session.add_all([d_live, d_delayed, d_offline, d_unpaired])
    db_session.flush()

    db_session.add(
        Alert(
            owner_id=op.id,
            device_id=d_offline.id,
            title="Offline chamber",
            message="No packet received",
            severity="critical",
            status="open",
        )
    )
    db_session.commit()

    res = client.get("/api/v1/admin/chambers?page=1&limit=10")
    assert res.status_code == 200
    body = res.json()
    assert body["facets"] == {"total": 4, "live": 1, "delayed": 1, "offline": 1, "unpaired": 1}
    # Exception-first ordering: offline -> delayed -> unpaired -> live
    assert [c["connection_state"] for c in body["items"]] == ["offline", "delayed", "unpaired", "live"]
    assert body["items"][0]["open_alert_count"] == 1

    # Filter by status:offline
    res_off = client.get("/api/v1/admin/chambers?q=status:offline")
    assert res_off.status_code == 200
    assert len(res_off.json()["items"]) == 1
    assert res_off.json()["items"][0]["serial_number"] == "ESP32-OFF-03"


def test_admin_audit_keyset_cursor_stable_under_concurrent_inserts(client: TestClient, db_session):
    admin = _seed_admin(db_session, email="admin.audit@example.com")
    app.dependency_overrides[get_current_admin] = lambda: admin

    base = datetime(2026, 12, 24, 1, 0, 0, tzinfo=timezone.utc)
    for i in range(7):
        db_session.add(
            ActivityLog(
                owner_id=None,
                actor_admin_id=admin.id,
                action="admin_updated" if i % 2 == 0 else "grant_device",
                resource=f"res:{i}",
                created_at=base + timedelta(seconds=i // 2),  # intentional timestamp ties
            )
        )
    db_session.commit()

    p1 = client.get("/api/v1/admin/audit?limit=3")
    assert p1.status_code == 200
    b1 = p1.json()
    assert len(b1["items"]) == 3
    assert b1["pagination"]["has_more"] is True
    cursor = b1["pagination"]["next_cursor"]
    assert cursor

    # Insert a brand-new log row while paginating — cursor must NOT duplicate or skip older rows!
    db_session.add(
        ActivityLog(
            owner_id=None,
            actor_admin_id=admin.id,
            action="concurrent_new_event",
            resource="res:new",
            created_at=base + timedelta(minutes=10),
        )
    )
    db_session.commit()

    p2 = client.get(f"/api/v1/admin/audit?limit=3&cursor={cursor}")
    assert p2.status_code == 200
    b2 = p2.json()
    ids_1 = {item["id"] for item in b1["items"]}
    ids_2 = {item["id"] for item in b2["items"]}
    assert ids_1.isdisjoint(ids_2)
    assert len(b2["items"]) == 3
    assert b2["pagination"]["has_more"] is True

    p3 = client.get(f"/api/v1/admin/audit?limit=3&cursor={b2['pagination']['next_cursor']}")
    assert p3.status_code == 200
    b3 = p3.json()
    assert len(b3["items"]) == 1
    assert b3["pagination"]["has_more"] is False


def test_unified_admin_search_and_bulk_acknowledge_alerts(client: TestClient, db_session):
    admin = _seed_admin(db_session, email="admin.search@example.com")
    app.dependency_overrides[get_current_admin] = lambda: admin

    op = User(
        google_subject="sub-search-op",
        email="maria.santos@farm.ph",
        display_name="Maria Santos",
        organization="Santos Urban Farm",
        role="operator",
        is_active=True,
    )
    db_session.add(op)
    db_session.flush()
    dev = Device(owner_id=op.id, name="Santos Chamber", serial_number="ESP32-SANTOS-99", status="online")
    db_session.add(dev)
    db_session.flush()

    a1 = Alert(owner_id=op.id, device_id=dev.id, title="Low tank", message="Refill needed", severity="critical", status="open")
    a2 = Alert(owner_id=op.id, device_id=dev.id, title="High temp", message="Ventilate", severity="warning", status="open")
    a3 = Alert(owner_id=op.id, device_id=dev.id, title="Old resolved", message="Done", severity="warning", status="resolved")
    db_session.add_all([a1, a2, a3])
    db_session.commit()

    res = client.get("/api/v1/admin/search?q=santos")
    assert res.status_code == 200
    s = res.json()
    assert len(s["accounts"]) == 1
    assert len(s["chambers"]) == 1
    assert s["chambers"][0]["title"] == "Santos Chamber"

    ack = client.post("/api/v1/admin/alerts/bulk-acknowledge", json={"alert_ids": [a1.id, a2.id, a3.id]})
    assert ack.status_code == 200
    ack_body = ack.json()
    assert ack_body["updated_count"] == 2
    assert set(ack_body["alert_ids"]) == {a1.id, a2.id}

    # Verify audit trail entry was recorded
    audit_row = db_session.query(ActivityLog).filter(ActivityLog.action == "bulk_acknowledge_alerts").first()
    assert audit_row is not None
    assert audit_row.actor_admin_id == admin.id
