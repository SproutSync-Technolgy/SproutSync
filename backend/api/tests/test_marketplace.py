"""Real persistence tests with isolated identities; no external services."""

from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.auth import get_current_user
from app.db import Base, get_db
from app.main import app
from app.models import ActivityLog, Batch, StoreListing, StoreModeration, User

INPUT = {
    "store_name": "Green Valley", "city": "Manila", "pickup": "Farm gate",
    "price_per_kg": 60, "min_order_kg": 1, "availability": "available",
    "contact_phone": "+639123456789", "published": True,
}


@pytest.fixture
def market():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        db.execute(text("create table evaluations(id integer primary key, batch_id integer, evaluator_id integer, rating integer)"))
        users = {}
        for role in ("operator", "evaluator", "pending", "admin", "superadmin", "guest", "unknown"):
            users[role] = User(google_subject=f"subject-{role}", email=f"{role}@private.invalid", display_name=role, phone="PRIVATE-PHONE", role=role, is_active=True)
        other = User(google_subject="other", email="other@private.invalid", display_name="Other grower", role="operator", is_active=True)
        users["other"] = other
        db.add_all(users.values())
        db.commit()
        app.dependency_overrides[get_db] = lambda: db
        with TestClient(app) as client:
            yield client, db, users
        app.dependency_overrides.clear()
    engine.dispose()


def login(users, role):
    app.dependency_overrides[get_current_user] = lambda: users[role]


def test_publication_contact_projection_and_moderation_survive_edits(market):
    client, db, users = market
    assert client.get("/api/v1/public/stores").json() == []
    login(users, "operator")
    response = client.put("/api/v1/operator/store", json={**INPUT, "published": False})
    assert response.status_code == 200
    store_id = response.json()["id"]
    assert client.get("/api/v1/public/stores").json() == []
    assert client.put("/api/v1/operator/store", json=INPUT).status_code == 200
    app.dependency_overrides.pop(get_current_user)
    public = client.get(f"/api/v1/public/stores/{store_id}")
    assert public.status_code == 200
    assert public.json()["contact_phone"] == INPUT["contact_phone"]
    assert public.json()["rating_average"] is None
    assert not set(public.json()) & {"owner_id", "published", "moderation", "email", "google_subject"}
    assert "PRIVATE-PHONE" not in public.text
    assert "private.invalid" not in public.text
    login(users, "admin")
    assert client.patch(f"/api/v1/admin/stores/{store_id}/moderation", json={"moderation": "hidden", "reason": "Unverified pickup information"}).status_code == 200
    login(users, "operator")
    assert client.put("/api/v1/operator/store", json={**INPUT, "store_name": "Updated store"}).json()["moderation"] == "hidden"
    assert client.get(f"/api/v1/public/stores/{store_id}").status_code == 404
    assert db.scalar(select(StoreModeration)).reason == "Unverified pickup information"
    assert db.scalar(select(ActivityLog).where(ActivityLog.action == "store_moderated")) is not None


@pytest.mark.parametrize("role", ["admin", "superadmin", "evaluator", "pending", "guest", "unknown"])
def test_only_growers_can_manage_own_store_or_batches(market, role):
    client, db, users = market
    login(users, role)
    assert client.get("/api/v1/operator/store").status_code == 403
    assert client.put("/api/v1/operator/store", json=INPUT).status_code == 403
    assert client.post("/api/v1/batches", json={"code": "NO", "started_at": "2026-12-12T00:00:00Z"}).status_code == 403
    assert client.patch("/api/v1/batches/1", json={"stage": "harvested"}).status_code == 403
    assert client.post("/api/v1/batches/1/archive").status_code == 403
    assert db.scalar(select(StoreListing)) is None


@pytest.mark.parametrize("role", ["operator", "evaluator", "pending", "guest", "unknown"])
def test_non_admin_roles_cannot_moderate(market, role):
    client, _db, users = market
    login(users, role)
    assert client.get("/api/v1/admin/stores").status_code == 403
    assert client.patch("/api/v1/admin/stores/x/moderation", json={"moderation": "visible", "reason": "Reviewed and verified details"}).status_code == 403


def test_ownership_no_self_promotion_and_inactive_account_denial(market):
    client, db, users = market
    login(users, "operator")
    store_id = client.put("/api/v1/operator/store", json=INPUT).json()["id"]
    login(users, "other")
    assert client.get("/api/v1/operator/store").json() is None
    assert client.put("/api/v1/operator/store", json={**INPUT, "owner_id": users["operator"].id}).status_code == 422
    assert client.put("/api/v1/operator/store", json={**INPUT, "moderation": "visible"}).status_code == 422
    assert client.get("/api/v1/public/stores?limit=101").status_code == 422
    users["operator"].is_active = False
    db.commit()
    login(users, "operator")
    assert client.put("/api/v1/operator/store", json=INPUT).status_code == 403
    assert client.get(f"/api/v1/public/stores/{store_id}").status_code == 404
    assert client.get("/api/v1/auth/capabilities").json()["permissions"] == []


@pytest.mark.parametrize("updates", [
    {"contact_phone": "", "contact_email": ""}, {"contact_email": "bad@address"},
    {"contact_phone": "javascript:alert(1)"}, {"price_per_kg": 0}, {"min_order_kg": -1},
    {"next_harvest_at": "2026-12-12T12:00:00"}, {"photo_key": "https://external.invalid/image"},
    {"store_name": " "}, {"price_per_kg": "Infinity"},
])
def test_invalid_listing_never_persists(market, updates):
    client, db, users = market
    login(users, "operator")
    assert client.put("/api/v1/operator/store", json={**INPUT, **updates}).status_code == 422
    assert db.scalar(select(StoreListing)) is None


def test_public_ratings_only_include_independent_active_qa(market):
    client, db, users = market
    login(users, "operator")
    store_id = client.put("/api/v1/operator/store", json=INPUT).json()["id"]
    batch = Batch(owner_id=users["operator"].id, code="B-1", started_at=datetime.now(UTC), stage="growing", status="active")
    db.add(batch)
    db.commit()
    for i, (role, rating) in enumerate((("evaluator", 4), ("operator", 5), ("admin", 1)), 1):
        db.execute(text("insert into evaluations values(:id,:batch,:reviewer,:rating)"), {"id": i, "batch": batch.id, "reviewer": users[role].id, "rating": rating})
    db.commit()
    result = client.get(f"/api/v1/public/stores/{store_id}").json()
    assert result["rating_average"] == 4
    assert result["rating_count"] == 1
    users["evaluator"].is_active = False
    db.commit()
    assert client.get(f"/api/v1/public/stores/{store_id}").json()["rating_count"] == 0


def test_anonymous_staff_routes_require_authentication_and_aliases_match(market):
    client, _db, users = market
    assert client.get("/api/v1/operator/store").status_code == 401
    assert client.put("/api/v1/operator/store", json=INPUT).status_code == 401
    assert client.get("/api/v1/admin/stores").status_code == 401
    login(users, "admin")
    admin = client.get("/api/v1/auth/capabilities").json()
    login(users, "superadmin")
    assert client.get("/api/v1/auth/capabilities").json() == admin
    assert "batches.manage" not in admin["permissions"]
    assert client.get("/api/v1/admin/stores").status_code == 200
