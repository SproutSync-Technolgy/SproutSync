"""Mobile contract tests. All devices, tokens and databases are isolated."""

from uuid import uuid4
from datetime import timedelta
from types import SimpleNamespace

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select, text, func
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app import auth, devices, mobile_api, workflows
from app.db import Base, get_db
from app.main import app
from app.models import (
    Admin,
    WorkspaceNotice,
    Batch,
    User,
    Device,
    DeviceLiveState,
    EvaluatorAccess,
    StoreListing,
    WorkflowRecord,
    Alert,
)


@pytest.fixture
def phone(monkeypatch):
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        for sql in (
            "trays(id integer primary key,owner_id integer,device_id integer,position integer)",
            "evaluations(id integer primary key,evaluator_id integer,batch_id integer,rating integer,comments text,created_at timestamp)",
            "notification_preferences(user_id integer primary key,alerts_enabled boolean,harvest_enabled boolean,email_summaries_enabled boolean)",
            "irrigation_schedules(owner_id int,device_id int,next_run_at timestamp,duration_seconds int,enabled boolean,is_demo boolean)",
            "watering_events(owner_id int,device_id int,batch_id int,occurred_at timestamp,volume_ml float,duration_seconds int,is_demo boolean)",
            "evidence_records(owner_id int,title text,result text,recorded_at timestamp,category text,notes text,batch_id int,is_demo boolean)",
        ):
            db.execute(text("create table " + sql))
        for n, r in enumerate(
            ["operator", "evaluator", "operator", "pending", "admin", "operator"], 1
        ):
            db.add(
                User(
                    google_subject=str(n),
                    email=f"{n}@example.invalid",
                    display_name=f"Person {n}",
                    role=r,
                    is_active=n != 6,
                )
            )
        db.flush()
        db.add_all(
            [
                Device(
                    owner_id=1,
                    name="Rig",
                    serial_number="LAB-01",
                    status="online",
                    mqtt_topic_prefix="test",
                    last_seen_at=workflows.now(),
                ),
                EvaluatorAccess(
                    owner_id=1, evaluator_id=2, evaluator_email="2@example.invalid"
                ),
                Alert(owner_id=1, title="Check device", message="Example"),
            ]
        )
        db.commit()

        async def verified(token):
            return {
                "id": token.credentials,
                "email": token.credentials + "@example.invalid",
                "email_confirmed_at": "yes",
            }, token.credentials

        monkeypatch.setattr(auth, "_fetch_supabase_profile", verified)
        app.dependency_overrides[get_db] = lambda: db
        with TestClient(app) as client:

            def call(path, user=1, body=None, key=None, method=None):
                headers = {
                    "Authorization": f"Bearer {user}",
                    "Idempotency-Key": str(key or uuid4()),
                }
                return client.request(
                    method or ("GET" if body is None else "POST"),
                    "/api/v1/mobile/" + path,
                    json=body,
                    headers=headers,
                )

            yield SimpleNamespace(
                db=db,
                call=call,
                action=lambda name, args, user=1, key=None: call(
                    "actions/" + name, user, {"args": args}, key
                ),
            )
        app.dependency_overrides.clear()
    engine.dispose()


@pytest.mark.parametrize(
    "identity,code",
    [
        (4, "ACCOUNT_PENDING_APPROVAL"),
        (5, "ADMIN_WEB_ONLY"),
        (6, "ACCOUNT_INACTIVE"),
        (99, "ACCOUNT_NOT_FOUND"),
    ],
)
def test_login_only(phone, identity, code):
    r = phone.call("session", identity)
    assert r.status_code == 403 and r.json()["detail"]["code"] == code
    assert phone.db.scalar(select(func.count(User.id))) == 6


def test_google_config_requires_database_guard(phone, monkeypatch):
    monkeypatch.setattr(mobile_api.settings, "mobile_google_existing_only", True)
    assert phone.call("config").json()["google_existing_only"] is False
    assert phone.call("session").json()["config"]["google_existing_only"] is False
    postgres = SimpleNamespace(
        get_bind=lambda: SimpleNamespace(dialect=SimpleNamespace(name="postgresql")),
        scalar=lambda query: True,
    )
    assert mobile_api.config(postgres)["google_existing_only"] is True
    monkeypatch.setattr(mobile_api.settings, "mobile_google_existing_only", False)
    assert mobile_api.config(postgres)["google_existing_only"] is False


@pytest.mark.parametrize("auth_status,expected", [(401, 401), (403, 401), (503, 503)])
def test_session_rejection_is_distinct_from_auth_outage(
    monkeypatch, auth_status, expected
):
    monkeypatch.setattr(auth.settings, "supabase_url", "https://example.invalid")
    monkeypatch.setattr(auth.settings, "supabase_anon_key", "anonymous-test")

    async def rejected(self, url, **kwargs):
        return httpx.Response(auth_status, request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx.AsyncClient, "get", rejected)
    with TestClient(app) as client:
        response = client.get(
            "/api/v1/mobile/session", headers={"Authorization": "Bearer test-only"}
        )
    assert response.status_code == expected


def test_admin_identity_takes_priority_over_staff(phone):
    phone.db.add(
        Admin(auth_user_id="1", email="1@example.invalid", admin_level="superadmin")
    )
    phone.db.commit()
    response = phone.call("session")
    assert response.status_code == 403
    assert response.json()["detail"]["code"] == "ADMIN_WEB_ONLY"


def test_inbox_beyond_page_boundary(phone):
    for recipient in [1] * 204 + [3]:
        phone.db.add(
            WorkspaceNotice(
                recipient_id=recipient,
                kind="harvest",
                title="Ready",
                body="Harvest",
                page="today",
            )
        )
    phone.db.commit()
    assert phone.call("session").json()["unread_count"] == 205
    assert phone.call("notifications/read", body={"mark_all": True}).is_success
    assert phone.call("session").json()["unread_count"] == 0
    assert phone.call("session", 3).json()["unread_count"] == 1


def test_session_preferences_and_inbox(phone):
    assert phone.call("session").json()["unread_count"] == 1
    assert (
        phone.call("profile", body={"role": "admin"}, method="PATCH").status_code == 422
    )
    assert (
        phone.call("profile", body={"phone": "09123456789"}, method="PATCH").json()[
            "phone"
        ]
        == "09123456789"
    )
    assert phone.call(
        "preferences",
        body={"alerts_enabled": False, "harvest_enabled": True},
        method="PUT",
    ).is_success
    assert not phone.call("session").json()["preferences"]["alerts_enabled"]
    assert phone.call("session").json()["unread_count"] == 0
    assert len(phone.call("notifications?unread=true").json()["items"]) == 1
    assert phone.call("notifications/read", body={"mark_all": True}).is_success
    assert not phone.call("notifications?unread=true").json()["items"]
    assert phone.action("applyForRole", []).status_code == 403
    assert phone.action("reviewApplication", []).status_code == 403


def test_tray_occupancy_survives_search_and_is_scoped_by_chamber(phone):
    phone.db.add(
        Device(
            owner_id=1,
            name="Second",
            serial_number="LAB-02",
            status="offline",
            mqtt_topic_prefix="second",
        )
    )
    phone.db.commit()
    args = [dict(chamberId=2, tray=2, seedLot="LOT-2", seedKg=1)]
    assert phone.action("startBatch", args, user=3).status_code == 409
    assert phone.action("startBatch", args).is_success
    assert phone.action("startBatch", args).status_code == 409
    filtered = phone.call("grower/trays?q=nonexistent&limit=1").json()
    assert not filtered["batches"]
    filled = [(s["chamber_id"], s["position"]) for s in filtered["slots"] if s["batch"]]
    assert filled == [(2, 2)]
    assert phone.call("grower/trays", 3).json()["slots"] == []


def test_batch_handoff_and_replay(phone):
    assert phone.call("grower/home").json()["slots"][0]["batch"] is None
    key = uuid4()
    args = [dict(chamberId=1, tray=1, seedLot="LOT-1", seedKg=1)]
    first = phone.action("startBatch", args, key=key)
    assert first.status_code == 200, first.text
    assert phone.action("startBatch", args, key=key).json() == first.json()
    assert (
        phone.action("startBatch", [dict(args[0], tray=2)], key=key).status_code == 409
    )
    assert phone.db.scalar(select(func.count(Batch.id))) == 1
    assert phone.call("grower/trays").json()["slots"][0]["batch"]["code"] == "B-001"
    assert phone.call("grower/batches/1", 3).status_code == 404
    for step in ["beginGrowing", "markReady"]:
        assert phone.action(step, [1]).is_success
    assert (
        phone.action("requestEvaluation", [1, 2, "Pickup", "Other"]).status_code == 422
    )
    handoff = "Pickup at the chamber"
    request = phone.action("requestEvaluation", [1, 2, "Pickup", handoff]).json()["id"]
    assert phone.db.get(WorkflowRecord, request).payload["handoff"] == handoff
    home = phone.call("evaluator/home", 2).json()
    assert home["new"] == 1 and home["next_up"]["id"] == request
    assert phone.call("grower/batches/1", 2).json()["allowed_actions"] == []
    assert phone.action("claimEvaluation", [request], 2).is_success
    assert phone.action("ackAlert", [1, ""], 2).status_code == 403
    assert phone.call("grower/home", 2).status_code == 403
    score = dict(
        criteria={k: 4 for k in workflows.CRITERIA},
        rating=4,
        observations="Observed an actual physical sample.",
    )
    assert phone.action("submitEvaluation", [request, score], 2).status_code == 422
    assert phone.action(
        "submitEvaluation", [request, dict(score, attested=True)], 2
    ).is_success
    assert phone.call("evaluator/requests", 2).json()["rated_30d"] == 1
    assert phone.call("grower/history").json()["items"]
    phone.db.query(EvaluatorAccess).delete()
    phone.db.commit()
    assert not phone.call("evaluator/home", 2).json()["evaluations"]


def test_directory_privacy_and_rate_limit(phone):
    phone.db.add(
        StoreListing(
            owner_id=1,
            store_name="Sprout Farm",
            city="Manila",
            pickup="Main square",
            price_per_kg=50,
            min_order_kg=1,
            published=True,
            availability="available",
        )
    )
    phone.db.commit()
    r = phone.call("stores?q=farm&city=Manila&availability=available&sort=lowest_price")
    assert r.json()["stats"]["approved_count"] == 1
    store = r.json()["items"][0]
    assert "owner_id" not in store and "example.invalid" not in r.text
    path = "stores/" + store["id"]
    assert "owner_id" not in phone.call(path).json()
    body = dict(reason="Other", details="Contact number is invalid.", confirmed=True)
    key = uuid4()
    results = [phone.call(path + "/report", body=body, key=key) for _ in range(6)]
    assert results[0].json()["report_code"] == results[1].json()["report_code"]
    assert results[-1].status_code == 429
    assert phone.db.scalar(select(func.count(WorkflowRecord.id))) == 1


def test_interlocks(phone, monkeypatch):
    def water(identity=1, key=None):
        return phone.call(
            "grower/chambers/1/water-now",
            identity,
            dict(action="pump_on", confirmed_safe=True),
            key=key,
        )

    assert water(2).status_code == 403 and water(3).status_code == 404
    assert water().status_code == 409
    live = DeviceLiveState(
        device_id=1, owner_id=1, received_at=workflows.now(), latest={}
    )
    phone.db.add(live)
    packet = dict(
        sensor_status="OK",
        sd_ok=True,
        water_level_percent=90,
        wastewater_level_percent=10,
    )
    for change in (
        dict(sd_ok=False),
        dict(sensor_status="FAULT"),
        dict(water_level_percent=0),
        dict(wastewater_level_percent=99),
    ):
        live.latest = {**packet, **change}
        phone.db.commit()
        assert water().status_code == 409
    live.latest = packet
    live.received_at = workflows.now() - timedelta(hours=2)
    phone.db.commit()
    assert water().status_code == 409
    live.received_at = workflows.now()
    phone.db.commit()
    monkeypatch.setattr(devices.settings, "mobile_supervised_irrigation", False)
    assert water().status_code == 503
    monkeypatch.setattr(devices.settings, "mobile_supervised_irrigation", True)
    from unittest.mock import Mock

    publish = Mock(return_value=dict(status="published"))
    monkeypatch.setattr(devices, "control_actuators", publish)
    key = uuid4()
    result = water(key=key).json()
    assert water(key=key).json() == result
    publish.assert_called_once()
    assert result["broker_ack"] and not result["flow_confirmed"]
