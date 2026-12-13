"""Prototype paths use isolated records and never contact equipment or providers."""
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.auth import get_current_user
from app.db import Base, get_db
from app.main import app
from app.models import Alert, Batch, Device, EvaluatorAccess, StoreListing, User, WorkflowRecord
from app.marketplace import public_reviews
from app.workflows import SANITATION


@pytest.fixture
def workflow():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        db.execute(text("create table trays(id integer primary key,owner_id integer,device_id integer,position integer)"))
        db.execute(text("create table evaluations(id integer primary key,evaluator_id integer,batch_id integer,rating integer,comments text,created_at timestamp)"))
        people = {}
        for name, role in [("grower", "operator"), ("other", "operator"), ("qa", "evaluator"), ("qa2", "evaluator"), ("admin", "admin"), ("pending", "pending")]:
            person = User(google_subject=name, email=f"{name}@example.invalid", display_name=name, role=role, is_active=True)
            db.add(person)
            db.flush()
            people[name] = person
        device = Device(owner_id=people["grower"].id, name="Test chamber", serial_number="TEST-01", status="offline")
        db.add(device)
        db.flush()
        for position in (1, 2, 3):
            db.execute(text("insert into trays(owner_id,device_id,position) values(:owner,:device,:position)"), {"owner": people["grower"].id, "device": device.id, "position": position})
        for evaluator in ("qa", "qa2"):
            db.add(EvaluatorAccess(owner_id=people["grower"].id, evaluator_id=people[evaluator].id, evaluator_email=people[evaluator].email))
        db.commit()
        app.dependency_overrides[get_db] = lambda: db
        with TestClient(app) as client:
            def login(name):
                app.dependency_overrides[get_current_user] = lambda: people[name]
            yield client, db, people, login
        app.dependency_overrides.clear()
    engine.dispose()


def action(client, name, *args):
    return client.post(f"/api/v1/workflow/actions/{name}", json={"args": list(args)})


def start(client):
    result = action(client, "startBatch", {"tray": 1, "seedKg": 1.5, "seedLot": "LOT-2026", "profileId": "", "notes": "Actual seed record"})
    assert result.status_code == 200, result.text
    return int(result.json()["id"])


def test_batch_traceability_releases_tray_only_after_recorded_harvest_and_cleaning(workflow):
    client, db, people, login = workflow
    login("grower")
    batch_id = start(client)
    assert action(client, "startBatch", {"tray": 1, "seedKg": 1, "seedLot": "LOT-2027"}).status_code == 409
    assert action(client, "recordSanitation", str(batch_id), list(SANITATION)).status_code == 409
    assert action(client, "beginGrowing", str(batch_id)).status_code == 200
    assert action(client, "markReady", str(batch_id)).status_code == 200
    stamp = (datetime.now(timezone.utc) - timedelta(seconds=1)).isoformat()
    # Use an earlier recorded start for the real weighed-harvest test.
    batch = db.get(Batch, batch_id)
    batch.started_at = datetime.now(timezone.utc) - timedelta(days=4)
    db.commit()
    assert action(client, "recordHarvest", str(batch_id), {"marketableKg": 5, "rejectedKg": 0.2, "reason": "Minor waste", "at": stamp}).status_code == 200
    assert action(client, "recordSanitation", str(batch_id), ["not a checklist"] * 5).status_code == 422
    assert action(client, "recordSanitation", str(batch_id), list(SANITATION)).status_code == 200
    db.refresh(batch)
    assert batch.status == "archived"
    assert start(client) != batch_id
    detail = client.get("/api/v1/workflow/state").json()["batchDetails"]
    recorded = next(d for d in detail if d["batchId"] == str(batch_id))
    assert recorded["harvest"]["marketableKg"] == 5
    assert recorded["sanitation"]["by"] == "grower"
    assert recorded["seedLot"] == "LOT-2026"


@pytest.mark.parametrize("actor", ["admin", "qa", "pending"])
def test_other_roles_cannot_run_grower_production(workflow, actor):
    client, db, people, login = workflow
    login(actor)
    assert action(client, "startBatch", {"tray": 1, "seedKg": 1, "seedLot": "LOT-2026"}).status_code == 403
    assert db.scalar(select(WorkflowRecord.id)) is None


def test_independent_quality_claim_scores_and_revoked_grants(workflow):
    client, db, people, login = workflow
    login("grower")
    batch_id = start(client)
    action(client, "beginGrowing", str(batch_id))
    action(client, "markReady", str(batch_id))
    result = action(client, "requestEvaluation", str(batch_id), None, "Sample ready for checking")
    assert result.status_code == 200
    check = result.json()["id"]
    assert action(client, "requestEvaluation", str(batch_id), None, "Again").status_code == 409
    assert action(client, "claimEvaluation", check).status_code == 403
    login("qa")
    assert action(client, "claimEvaluation", check).status_code == 200
    login("qa2")
    assert action(client, "claimEvaluation", check).status_code == 404
    login("qa")
    criteria = {"Appearance & color": 4, "Length & uniformity": 4, "Freshness & odor": 4, "Texture & crispness": 4}
    payload = {"rating": 4, "criteria": criteria, "observations": "Measured the sample independently", "photo": False}
    grant = db.scalar(select(EvaluatorAccess).where(EvaluatorAccess.evaluator_id == people["qa"].id))
    db.delete(grant)
    db.commit()
    assert action(client, "submitEvaluation", check, payload).status_code == 404
    db.add(EvaluatorAccess(owner_id=people["grower"].id, evaluator_id=people["qa"].id, evaluator_email=people["qa"].email))
    db.commit()
    assert action(client, "submitEvaluation", check, {**payload, "criteria": {"Appearance & color": 5}}).status_code == 422
    assert action(client, "submitEvaluation", check, {**payload, "photo": True}).status_code == 422
    assert action(client, "submitEvaluation", check, payload).status_code == 200
    assert action(client, "submitEvaluation", check, payload).status_code == 409
    assert db.execute(text("select rating,comments from evaluations")).one()[0] == 4
    login("other")
    assert client.get("/api/v1/workflow/state").json()["evaluations"] == []


def test_pending_application_and_admin_review_do_not_grant_access_from_role_choice(workflow):
    client, db, people, login = workflow
    login("pending")
    result = action(client, "applyForRole", "operator", "ESP32-TEST-001", "Manila")
    assert result.status_code == 200
    application = result.json()["id"]
    assert people["pending"].role == "pending"
    assert action(client, "reviewApplication", application, "approved").status_code == 403
    login("qa")
    assert client.get("/api/v1/workflow/state").json()["applications"] == []
    login("admin")
    assert action(client, "reviewApplication", application, "approved").status_code == 200
    assert people["pending"].role == "operator"
    assert action(client, "reviewApplication", application, "approved").status_code == 409


def test_support_conversation_is_private_and_preserves_replies(workflow):
    client, db, people, login = workflow
    login("grower")
    result = action(client, "createTicket", "Chamber question", "Please help review my connection settings", "Machine")
    ticket = result.json()["id"]
    login("other")
    assert action(client, "replyTicket", ticket, "An unrelated grower").status_code == 404
    assert client.get("/api/v1/workflow/state").json()["tickets"] == []
    login("admin")
    assert action(client, "replyTicket", ticket, "Check the controller serial under Machine & repairs").status_code == 200
    login("grower")
    saved = client.get("/api/v1/workflow/state").json()["tickets"][0]
    assert saved["status"] == "answered" and saved["replies"][0]["role"] == "admin"
    assert action(client, "closeTicket", ticket, "Close it").status_code == 403
    login("admin")
    assert action(client, "closeTicket", ticket, "The connection is restored").status_code == 200


def test_public_report_and_moderation_do_not_expose_private_accounts(workflow):
    client, db, people, login = workflow
    listing = StoreListing(owner_id=people["grower"].id, store_name="Test farm", city="Manila", pickup="Farm gate", price_per_kg=100, min_order_kg=1, published=True)
    db.add(listing)
    db.commit()
    body = {"storeId": listing.id, "reason": "Incorrect stock", "details": "The store has no stock despite its public listing", "source": "web"}
    response = client.post("/api/v1/workflow/public-report", json=body)
    assert response.status_code == 201
    assert not any(k in response.text for k in ["owner_id", "google_subject", "email"])
    login("admin")
    report = client.get("/api/v1/workflow/state").json()["reports"][0]
    assert action(client, "moderateReport", report["id"], "hide").status_code == 200
    db.refresh(listing)
    assert listing.moderation == "hidden"
    assert client.post("/api/v1/workflow/public-report", json=body).status_code == 404
    assert action(client, "reinstateListing", str(people["grower"].id)).status_code == 200
    db.refresh(listing)
    assert listing.moderation == "visible"


def test_admin_cannot_change_own_role_and_grower_cannot_promote_self(workflow):
    client, db, people, login = workflow
    login("grower")
    assert action(client, "setUserRole", str(people["grower"].id), "admin").status_code == 403
    login("admin")
    assert action(client, "setUserRole", str(people["admin"].id), "operator").status_code == 409
    assert action(client, "setUserRole", str(people["grower"].id), "evaluator").status_code == 200


def test_reference_profile_versions_persist_without_operating_devices(workflow):
    client, db, people, login = workflow
    values = {"name": "Reviewed reference", "growDays": 4, "turnaroundDays": 1, "rinseEveryH": 4, "rinseSecondsPerTray": 15, "ranges": {"airTemp": [25, 28], "humidity": [80, 90], "waterTemp": [18, 24], "light": [0, 10]}, "lowFreshPct": 15, "highWastePct": 85, "note": "Reference values checked for recordkeeping only"}
    login("grower")
    assert action(client, "saveProfileDraft", {}, values).status_code == 403
    login("admin")
    assert action(client, "saveProfileDraft", {}, {**values, "ranges": {"airTemp": [28, 25]}}).status_code == 422
    draft = action(client, "saveProfileDraft", {}, values).json()["id"]
    assert action(client, "approveProfile", draft).status_code == 200
    state = client.get("/api/v1/workflow/state").json()
    assert state["profiles"][0]["status"] == "approved"
    next_draft = action(client, "saveProfileDraft", {}, {**values, "growDays": 5}).json()["id"]
    assert action(client, "approveProfile", next_draft).status_code == 200
    statuses = {r["id"]: r["status"] for r in client.get("/api/v1/workflow/state").json()["profiles"]}
    assert statuses[draft] == "retired" and statuses[next_draft] == "approved"
    device = db.scalar(select(Device))
    assert device.status == "offline" and device.last_seen_at is None


def test_tank_note_does_not_create_or_replace_sensor_measurements(workflow):
    client, db, people, login = workflow
    login("grower")
    assert action(client, "recordTankEvent", "freshTank").status_code == 200
    saved = client.get("/api/v1/workflow/state").json()["maintenance"][0]
    assert saved["issue"] == "Operator reported a clean-water refill"
    assert "freshTank" not in saved or not isinstance(saved.get("freshTank"), (int, float))


def test_alert_notes_are_attributable_private_and_do_not_change_measurements(workflow):
    client, db, people, login = workflow
    alert = Alert(owner_id=people["grower"].id, title="Low clean water", message="Measured low water", severity="warning", category="water", recommended_action="Refill the tank", status="active")
    db.add(alert)
    db.commit()
    login("other")
    assert action(client, "ackAlert", str(alert.id), "Checking now").status_code == 404
    login("grower")
    assert action(client, "ackAlert", str(alert.id), "Checking the actual tank").status_code == 200
    assert action(client, "resolveAlert", str(alert.id), "Refilled and inspected the clean-water tank").status_code == 200
    responses = client.get("/api/v1/workflow/state").json()["alertResponses"]
    saved = next(row for row in responses if "ackNote" in row)
    assert saved["ackBy"] == "grower" and saved["ackNote"] == "Checking the actual tank"
    assert next(row for row in responses if "resolution" in row)["resolution"] == "Refilled and inspected the clean-water tank"
    db.refresh(alert)
    assert alert.message == "Measured low water" and alert.status == "resolved"
    login("other")
    assert client.get("/api/v1/workflow/state").json()["alertResponses"] == []


def test_warning_flag_is_cleared_by_review_without_publishing_private_draft(workflow):
    client, db, people, login = workflow
    listing = StoreListing(owner_id=people["grower"].id, store_name="Actual farm", city="Manila", pickup="Gate", price_per_kg=100, min_order_kg=1, published=True)
    db.add(listing)
    db.commit()
    assert client.post("/api/v1/workflow/public-report", json={"storeId": listing.id, "reason": "Incorrect stock", "details": "The published stock information was inaccurate", "source": "web"}).status_code == 201
    login("admin")
    report = client.get("/api/v1/workflow/state").json()["reports"][0]["id"]
    assert action(client, "moderateReport", report, "warn").status_code == 200
    assert public_reviews(db, [people["grower"].id]) == {people["grower"].id}
    listing.published = False
    db.commit()
    assert action(client, "reinstateListing", str(people["grower"].id)).status_code == 200
    assert public_reviews(db, [people["grower"].id]) == set()
    db.refresh(listing)
    assert not listing.published


def test_account_history_preserves_reason_and_cannot_be_written_by_grower(workflow):
    client, db, people, login = workflow
    login("grower")
    assert action(client, "setUserStatus", str(people["other"].id), "archived", "Chamber returned").status_code == 403
    login("admin")
    assert action(client, "setUserStatus", str(people["other"].id), "archived", "Chamber returned").status_code == 200
    saved = client.get("/api/v1/workflow/state").json()["accountStates"][0]
    assert saved["status"] == "archived" and saved["statusNote"] == "Chamber returned"
    assert not people["other"].is_active


def test_revoke_releases_only_unfinished_checks_and_is_scoped(workflow):
    client, db, people, login = workflow
    login("grower")
    batch = start(client)
    action(client, "beginGrowing", batch)
    action(client, "markReady", batch)
    check = action(client, "requestEvaluation", batch, None, "Review").json()["id"]
    login("qa")
    assert action(client, "claimEvaluation", check).status_code == 200
    login("other")
    assert action(client, "revokeEvaluator", people["qa"].id).status_code == 404
    login("grower")
    assert action(client, "revokeEvaluator", people["qa"].id).status_code == 200
    login("qa")
    assert not client.get("/api/v1/workflow/state").json()["evaluations"]
    assert action(client, "submitEvaluation", check, {}).status_code == 404
    login("qa2")
    assert action(client, "claimEvaluation", check).status_code == 200


def test_private_receipts_and_validation(workflow):
    client, db, people, login = workflow
    login("grower")
    assert action(client, "startBatch", {"tray": True, "seedKg": 1, "seedLot": "LOT1"}).status_code == 422
    assert action(client, "addMaintenance", {"kind": [], "priority": {}, "issue": "Test problem"}).status_code == 422
    assert action(client, "beginGrowing", "?").status_code == 422
    assert action(client, "createTicket", "Check tray", "Can you help with an offline tray?").status_code == 200
    login("admin")
    notice = client.get("/api/v1/workflow/state").json()["notices"][0]
    login("other")
    assert not client.get("/api/v1/workflow/state").json()["notices"]
    action(client, "markNotices", [notice["id"]])
    login("admin")
    assert not client.get("/api/v1/workflow/state").json()["notices"][0]["readBy"]
    action(client, "markNotices", [notice["id"]])
    assert client.get("/api/v1/workflow/state").json()["notices"][0]["readBy"] == [str(people["admin"].id)]


def test_report_window_and_whitespace(workflow):
    client, db, people, login = workflow
    body = {"storeId": "missing", "reason": "Spam", "details": " " * 30, "source": "mobile"}
    assert client.post("/api/v1/workflow/public-report", json=body).status_code == 422
    body["details"] = "Incorrect contact details displayed"
    for i in range(5):
        assert client.post("/api/v1/workflow/public-report", json=body).status_code == 404
    assert client.post("/api/v1/workflow/public-report", json=body).status_code == 429


def test_stable_cursor_and_role_boundary(workflow):
    client, db, people, login = workflow
    for i in range(503):
        db.add(WorkflowRecord(kind="ticket", owner_id=people["grower"].id, status="open", payload={"subject": str(i)}))
    db.commit()
    login("grower")
    path = "/api/v1/workflow/state"
    page = client.get(path).json()
    assert len(page["tickets"]) == 500
    tail = client.get(path, params={"before": page["nextCursor"]}).json()
    assert not tail["nextCursor"]
    assert len({row["id"] for row in page["tickets"] + tail["tickets"]}) == 503
    login("other")
    assert client.get(path, params={"before": page["nextCursor"]}).status_code == 422
