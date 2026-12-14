"""Explicitly published store information; never serialize a private user profile."""

from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import bindparam, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import Principal, audit_actor_kwargs
from app.db import get_db
from app.models import ActivityLog, StoreListing, StoreModeration, User, WorkflowRecord
from app.permissions import require_permission

router = APIRouter(prefix="/api/v1", tags=["marketplace"])


class ListingInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, allow_inf_nan=False)

    store_name: str = Field(min_length=2, max_length=120)
    city: str = Field(min_length=2, max_length=120)
    pickup: str = Field(min_length=2, max_length=240)
    hours: str = Field(default="", max_length=120)
    price_per_kg: float = Field(gt=0, le=1_000_000)
    min_order_kg: float = Field(gt=0, le=10_000)
    availability: Literal["available", "limited", "sold_out"]
    next_harvest_at: datetime | None = None
    contact_phone: str = Field(default="", max_length=40)
    contact_email: str = Field(default="", max_length=320)
    description: str = Field(default="", max_length=2000)
    photo_key: Literal["harvest", "growing", "early", "packed", "market"] = "harvest"
    published: bool = False

    @field_validator("contact_email")
    @classmethod
    def email_format(cls, value: str) -> str:
        import re
        if value and not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", value):
            raise ValueError("Enter a valid public contact email")
        return value.lower()

    @field_validator("contact_phone")
    @classmethod
    def phone_format(cls, value: str) -> str:
        import re
        if value and not re.fullmatch(r"\+?[0-9][0-9 ()-]{5,38}[0-9]", value):
            raise ValueError("Enter a valid public contact phone")
        return value

    @field_validator("next_harvest_at")
    @classmethod
    def aware_date(cls, value: datetime | None) -> datetime | None:
        if value and value.tzinfo is None:
            raise ValueError("Harvest date must include a timezone")
        return value

    @model_validator(mode="after")
    def public_contact_required(self):
        if self.published and not (self.contact_phone or self.contact_email):
            raise ValueError("Add a public contact before publishing")
        return self


class PublicListingResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    store_name: str
    city: str
    pickup: str
    hours: str
    price_per_kg: float
    min_order_kg: float
    availability: str
    next_harvest_at: datetime | None
    contact_phone: str
    contact_email: str
    description: str
    photo_key: str
    updated_at: datetime
    rating_average: float | None = None
    rating_count: int = 0
    under_review: bool = False


class PrivateListingResponse(PublicListingResponse):
    owner_id: int
    published: bool
    moderation: str


class ModerationInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    moderation: Literal["visible", "hidden"]
    reason: str = Field(min_length=10, max_length=500)


def public_query():
    return select(StoreListing).join(User, User.id == StoreListing.owner_id).where(
        StoreListing.published.is_(True), StoreListing.moderation == "visible",
        User.role == "operator", User.is_active.is_(True),
    )


def public_ratings(db: Session, owner_ids: list[int]) -> dict[int, tuple[float | None, int]]:
    if not owner_ids:
        return {}
    rows = db.execute(text("""
        select b.owner_id, round(avg(e.rating), 1), count(e.id)
        from evaluations e join batches b on b.id=e.batch_id
        join users u on u.id=e.evaluator_id
        where b.owner_id in :owners and u.role='evaluator' and u.is_active=true
          and e.evaluator_id<>b.owner_id group by b.owner_id
    """).bindparams(bindparam("owners", expanding=True)), {"owners": owner_ids})
    return {row[0]: (float(row[1]) if row[1] is not None else None, row[2]) for row in rows}


def public_reviews(db: Session, owner_ids: list[int]) -> set[int]:
    if not owner_ids:
        return set()
    rows = db.scalars(select(WorkflowRecord.owner_id).distinct().where(WorkflowRecord.kind == "report", WorkflowRecord.owner_id.in_(owner_ids), WorkflowRecord.status == "resolved", WorkflowRecord.payload["action"].as_string() == "Warning issued to operator", WorkflowRecord.payload["reinstated"].as_boolean().is_not(True)))
    return set(rows)


def public_response(listing: StoreListing, ratings: dict[int, tuple[float | None, int]], reviews: set[int] | None = None) -> PublicListingResponse:
    response = PublicListingResponse.model_validate(listing)
    # Only independent evaluator records contribute. No private identity leaves here.
    response.rating_average, response.rating_count = ratings.get(listing.owner_id, (None, 0))
    response.under_review = listing.owner_id in (reviews or set())
    return response


@router.get("/public/stores", response_model=list[PublicListingResponse])
def public_stores(
    limit: int = Query(60, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
):
    """Browse a bounded page of explicitly published grower stores anonymously.

    Returns only grower-entered public contact fields and independent aggregate
    ratings. Inactive growers, drafts and moderated stores are excluded. Stable
    ordering is by store name and ID; no private operational evidence is returned.
    """
    rows = db.scalars(public_query().order_by(StoreListing.store_name, StoreListing.id).offset(offset).limit(limit)).all()
    ratings = public_ratings(db, [row.owner_id for row in rows])
    reviews = public_reviews(db, [row.owner_id for row in rows])
    return [public_response(row, ratings, reviews) for row in rows]


@router.get("/public/stores/{store_id}", response_model=PublicListingResponse)
def public_store(store_id: str, db: Session = Depends(get_db)):
    """Open a public storefront without authentication or a buyer account.

    Missing, unpublished, hidden and inactive-owner stores all return 404 so a
    buyer cannot distinguish private listing states. Contact information is
    explicitly supplied for publication rather than copied from private profiles.
    """
    listing = db.scalar(public_query().where(StoreListing.id == store_id))
    if listing is None:
        raise HTTPException(404, "Store not available")
    return public_response(listing, public_ratings(db, [listing.owner_id]), public_reviews(db, [listing.owner_id]))


@router.get("/operator/store", response_model=PrivateListingResponse | None)
def own_store(user: User = Depends(require_permission("listings.manage")), db: Session = Depends(get_db)):
    """Read the authenticated grower's own draft or published listing.

    Only active operators can call this route. A missing listing is a legitimate
    null result. No caller-supplied owner ID is accepted and other growers' drafts
    cannot be requested by changing a URL or query parameter.
    """
    return db.scalar(select(StoreListing).where(StoreListing.owner_id == user.id))


@router.put("/operator/store", response_model=PrivateListingResponse)
def save_store(payload: ListingInput, user: User = Depends(require_permission("listings.manage")), db: Session = Depends(get_db)):
    """Save the owning grower's store and explicit publication preference.

    Validate public contacts, positive prices, availability and dates before
    persisting. Each save is audited. A grower cannot set ownership or moderation;
    an administrator's hidden state survives subsequent grower edits.
    """
    listing = db.scalar(select(StoreListing).where(StoreListing.owner_id == user.id).with_for_update())
    if listing is None:
        listing = StoreListing(owner_id=user.id, **payload.model_dump())
        db.add(listing)
    else:
        for key, value in payload.model_dump().items():
            setattr(listing, key, value)
        listing.updated_at = datetime.now(timezone.utc)
    db.add(ActivityLog(owner_id=user.id, actor_id=user.id, action="store_saved", resource="store_listing"))
    try:
        db.commit()
    except IntegrityError as conflict:
        db.rollback()
        raise HTTPException(409, "A store was saved concurrently. Reload and try again.") from conflict
    db.refresh(listing)
    return listing


@router.get("/admin/stores", response_model=list[PrivateListingResponse])
def admin_stores(user: User = Depends(require_permission("listings.moderate")), db: Session = Depends(get_db), limit: int = Query(100, ge=1, le=100), offset: int = Query(0, ge=0)):
    """Read a bounded page of all store drafts and publication states for review.

    Requires an active administrator or compatible legacy superadmin account.
    Ordered by most recent update then ID. This private response includes owner
    and moderation state and must not be used for anonymous buyer pages.
    """
    return db.scalars(select(StoreListing).order_by(StoreListing.updated_at.desc(), StoreListing.id).offset(offset).limit(limit)).all()


@router.patch("/admin/stores/{store_id}/moderation", response_model=PrivateListingResponse)
def moderate_store(store_id: str, payload: ModerationInput, user: Principal = Depends(require_permission("listings.moderate")), db: Session = Depends(get_db)):
    """Hide or restore a store's directory eligibility with an audited reason.

    Only active administrators can moderate. Restoring eligibility does not
    publish a grower's draft or reactivate an account. The reason is retained in
    private history and never included in the public store projection.
    """
    listing = db.scalar(select(StoreListing).where(StoreListing.id == store_id).with_for_update())
    if listing is None:
        raise HTTPException(404, "Store not found")
    listing.moderation = payload.moderation
    listing.updated_at = datetime.now(timezone.utc)
    actor_cols = audit_actor_kwargs(user)
    db.add(ActivityLog(owner_id=listing.owner_id, action="store_moderated", resource=f"store:{listing.id}:{payload.moderation}", **actor_cols))
    # Retain reason privately, never in the public listing projection.
    db.add(StoreModeration(store_id=listing.id, moderation=payload.moderation, reason=payload.reason, **actor_cols))
    db.commit()
    db.refresh(listing)
    return listing
