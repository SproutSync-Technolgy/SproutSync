"""Database models for local identity and authenticated sessions."""

from datetime import datetime

from sqlalchemy import JSON, Boolean, CheckConstraint, DateTime, Float, ForeignKey, ForeignKeyConstraint, Index, Integer, String, UniqueConstraint, Uuid, func, text
from uuid import UUID
from uuid import uuid4
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


class User(Base):
    """A non-admin user (grower, evaluator, or pending applicant)."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    google_subject: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    display_name: Mapped[str] = mapped_column(String(200))
    first_name: Mapped[str] = mapped_column(String(80), default="", server_default="")
    last_name: Mapped[str] = mapped_column(String(80), default="", server_default="")
    organization: Mapped[str] = mapped_column(String(160), default="", server_default="")
    phone: Mapped[str] = mapped_column(String(40), default="", server_default="")
    phone_e164: Mapped[str | None] = mapped_column(String(20), nullable=True, index=True)
    phone_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    avatar_url: Mapped[str | None] = mapped_column(String(1000))
    role: Mapped[str] = mapped_column(String(32), default="pending", server_default="pending")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    profile_complete: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    registration_provider: Mapped[str] = mapped_column(String(32), default="email", server_default="email")
    onboarding_email_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    verification_code_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    verification_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    verification_attempts: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    verification_last_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    verification_locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    sms_verification_code_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    sms_verification_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    sms_verification_attempts: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    sms_verification_last_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    sms_verification_locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    sessions: Mapped[list["SessionRecord"]] = relationship(back_populates="user", cascade="all, delete-orphan")


class Admin(Base):
    """A dedicated administrator identity isolated from public.users."""

    __tablename__ = "admins"
    __table_args__ = (
        CheckConstraint("admin_level in ('admin', 'superadmin')", name="admins_level_check"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    auth_user_id: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    display_name: Mapped[str] = mapped_column(String(200), default="", server_default="")
    first_name: Mapped[str] = mapped_column(String(80), default="", server_default="")
    last_name: Mapped[str] = mapped_column(String(80), default="", server_default="")
    organization: Mapped[str] = mapped_column(
        String(160), default="SproutSync Administration", server_default="SproutSync Administration"
    )
    phone: Mapped[str] = mapped_column(String(40), default="", server_default="")
    avatar_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    admin_level: Mapped[str] = mapped_column(String(32), default="admin", server_default="admin")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    mfa_enrolled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    invited_by: Mapped[int | None] = mapped_column(ForeignKey("admins.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    @property
    def role(self) -> str:
        return self.admin_level

    @property
    def google_subject(self) -> str:
        return self.auth_user_id

    @property
    def profile_complete(self) -> bool:
        return True

    @property
    def registration_provider(self) -> str:
        return "email"

    @property
    def onboarding_email_verified_at(self) -> datetime | None:
        return self.created_at

    @property
    def phone_e164(self) -> str | None:
        return None

    @property
    def phone_verified_at(self) -> datetime | None:
        return None


class StoreListing(Base):
    """A grower's intentionally public store, private until publication."""

    __tablename__ = "store_listings"
    __table_args__ = (
        CheckConstraint("price_per_kg > 0 and price_per_kg <= 1000000", name="store_price_check"),
        CheckConstraint("min_order_kg > 0 and min_order_kg <= 10000", name="store_minimum_check"),
        CheckConstraint("availability in ('available','limited','sold_out')", name="store_availability_check"),
        CheckConstraint("moderation in ('visible','hidden')", name="store_moderation_check"),
        CheckConstraint("photo_key in ('harvest','growing','early','packed','market')", name="store_photo_check"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), unique=True)
    store_name: Mapped[str] = mapped_column(String(120))
    city: Mapped[str] = mapped_column(String(120))
    pickup: Mapped[str] = mapped_column(String(240))
    hours: Mapped[str] = mapped_column(String(120), default="", server_default="")
    price_per_kg: Mapped[float] = mapped_column(Float)
    min_order_kg: Mapped[float] = mapped_column(Float)
    availability: Mapped[str] = mapped_column(String(16), default="sold_out", server_default="sold_out")
    next_harvest_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    contact_phone: Mapped[str] = mapped_column(String(40), default="", server_default="")
    contact_email: Mapped[str] = mapped_column(String(320), default="", server_default="")
    description: Mapped[str] = mapped_column(String(2000), default="", server_default="")
    photo_key: Mapped[str] = mapped_column(String(16), default="harvest", server_default="harvest")
    published: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    moderation: Mapped[str] = mapped_column(String(16), default="visible", server_default="visible")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class StoreModeration(Base):
    """Private, attributable store moderation history."""

    __tablename__ = "store_moderation"
    id: Mapped[int] = mapped_column(primary_key=True)
    store_id: Mapped[str] = mapped_column(ForeignKey("store_listings.id", ondelete="RESTRICT"), index=True)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=True)
    actor_admin_id: Mapped[int | None] = mapped_column(ForeignKey("admins.id", ondelete="RESTRICT"), nullable=True)
    moderation: Mapped[str] = mapped_column(String(16))
    reason: Mapped[str] = mapped_column(String(500))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SessionRecord(Base):
    """A hashed bearer token with an expiry timestamp."""

    __tablename__ = "sessions"

    id: Mapped[int] = mapped_column(primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    user: Mapped[User] = relationship(back_populates="sessions")


class Batch(Base):
    """A grower's production batch and its current lifecycle state."""

    __tablename__ = "batches"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    code: Mapped[str] = mapped_column(String(64), index=True)
    seed_type: Mapped[str] = mapped_column(String(120), default="Mung beans")
    seed_weight_grams: Mapped[float | None]
    stage: Mapped[str] = mapped_column(String(32), default="soaking")
    status: Mapped[str] = mapped_column(String(32), default="active", index=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    started_at: Mapped[datetime]
    target_harvest_at: Mapped[datetime | None]
    notes: Mapped[str | None]
    tray_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    owner: Mapped[User] = relationship()


class Device(Base):
    """An IoT chamber controller device assigned to an operator."""

    __tablename__ = "devices"
    __table_args__ = (UniqueConstraint("id", "owner_id", name="devices_id_owner_unique"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    serial_number: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    status: Mapped[str] = mapped_column(String(32), default="pending", server_default="pending")
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    mqtt_topic_prefix: Mapped[str | None] = mapped_column(String(160), unique=True, nullable=True)
    connection_requested_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    requires_serial_number: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    firmware_version: Mapped[str | None] = mapped_column(String(64), nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    granted_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    granted_by_admin_id: Mapped[int | None] = mapped_column(ForeignKey("admins.id", ondelete="SET NULL"), nullable=True)
    granted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    owner: Mapped[User] = relationship(foreign_keys=[owner_id])


class TelemetryReading(Base):
    """A state event, legacy packet, or labelled historical average."""

    __tablename__ = "telemetry_readings"
    __table_args__ = (
        UniqueConstraint(
            "device_id", "message_id", name="telemetry_device_message_unique"
        ),
        CheckConstraint(
            "aggregation in ('raw', 'hourly', 'daily', 'event', 'minute', 'five_min', 'five_minute')",
            name="telemetry_aggregation_check",
        ),
        CheckConstraint("sample_count > 0", name="telemetry_sample_count_check"),
        CheckConstraint(
            "fault_count >= 0 and fault_count <= sample_count",
            name="telemetry_fault_count_check",
        ),
        Index(
            "telemetry_rollup_bucket_unique",
            "device_id",
            "aggregation",
            "recorded_at",
            unique=True,
            postgresql_where=text("aggregation in ('hourly', 'daily')"),
            sqlite_where=text("aggregation in ('hourly', 'daily')"),
        ),
        Index(
            "telemetry_legacy_five_minute_unique",
            "device_id", "recorded_at", unique=True,
            postgresql_where=text("aggregation='five_minute'"),
            sqlite_where=text("aggregation='five_minute'"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    device_id: Mapped[int] = mapped_column(ForeignKey("devices.id"), index=True)
    temperature_c: Mapped[float | None] = mapped_column(Float)
    humidity_percent: Mapped[float | None] = mapped_column(Float)
    water_temperature_c: Mapped[float | None] = mapped_column(Float)
    light_lux: Mapped[float | None] = mapped_column(Float)
    water_level_percent: Mapped[float | None] = mapped_column(Float)
    wastewater_level_percent: Mapped[float | None] = mapped_column(Float)
    voltage: Mapped[float | None] = mapped_column(Float)
    sd_ok: Mapped[bool | None] = mapped_column(Boolean)
    sensor_status: Mapped[str] = mapped_column(String(120), default="NONE", server_default="NONE")
    message_id: Mapped[str | None] = mapped_column(String(128))
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    aggregation: Mapped[str] = mapped_column(
        String(16), default="raw", server_default="raw"
    )
    sample_count: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    fault_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    metric_counts: Mapped[dict[str, int]] = mapped_column(
        JSON, default=dict, server_default="{}"
    )
    metric_stats: Mapped[dict] = mapped_column(JSON, default=dict, server_default="{}")
    window_started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    window_ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class DeviceLiveState(Base):
    """One mutable live packet and bounded private aggregation state per device."""

    __tablename__ = "device_live_state"
    __table_args__ = (ForeignKeyConstraint(["device_id", "owner_id"], ["devices.id", "devices.owner_id"], ondelete="CASCADE"),)
    device_id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(Integer, index=True)
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    latest: Mapped[dict] = mapped_column(JSON, default=dict)
    minute_preview: Mapped[dict] = mapped_column(JSON, default=dict)
    history_state: Mapped[dict] = mapped_column(JSON, default=dict)
    flush_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    stale_seconds: Mapped[int] = mapped_column(Integer, default=30, server_default="30")


class Alert(Base):
    """A chamber issue or device alert with an optional idempotent report key."""

    __tablename__ = "alerts"
    __table_args__ = (UniqueConstraint("owner_id", "report_key", name="alerts_report_key_unique"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    device_id: Mapped[int | None] = mapped_column(ForeignKey("devices.id"))
    batch_id: Mapped[int | None] = mapped_column(ForeignKey("batches.id"))
    title: Mapped[str] = mapped_column(String)
    message: Mapped[str] = mapped_column(String)
    recommended_action: Mapped[str] = mapped_column(String, default="")
    severity: Mapped[str] = mapped_column(String, default="warning")
    status: Mapped[str] = mapped_column(String, default="open")
    category: Mapped[str] = mapped_column(String, default="device")
    report_key: Mapped[UUID | None] = mapped_column(Uuid)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class EvaluatorAccess(Base):
    """Explicit access grant from an operator workspace to an evaluator."""

    __tablename__ = "evaluator_access"
    __table_args__ = (UniqueConstraint("owner_id", "evaluator_email", name="evaluator_access_owner_email_unique"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    evaluator_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=True)
    evaluator_email: Mapped[str] = mapped_column(String(320), index=True)
    granted_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    granted_by_admin_id: Mapped[int | None] = mapped_column(ForeignKey("admins.id", ondelete="SET NULL"), nullable=True)
    granted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AccessRequest(Base):
    """Request from a pending user to join an operator's workspace."""

    __tablename__ = "access_requests"

    id: Mapped[int] = mapped_column(primary_key=True)
    evaluator_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    operator_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    status: Mapped[str] = mapped_column(String(32), default="pending", server_default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class ActivityLog(Base):
    """Immutable audit trail of actions taken in the workspace."""

    __tablename__ = "activity_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    actor_admin_id: Mapped[int | None] = mapped_column(ForeignKey("admins.id", ondelete="SET NULL"), nullable=True)
    action: Mapped[str] = mapped_column(String(64), index=True)
    resource: Mapped[str] = mapped_column(String(255))
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class WorkflowRecord(Base):
    """Private, validated workflow records linked to their real operational owner.

    The discriminator selects an explicit server action contract. Browsers cannot
    read or patch these documents directly; no arbitrary JSON mutation is exposed.
    """

    __tablename__ = "workflow_records"
    __table_args__ = (
        CheckConstraint("kind in ('batch','quality','application','name','ticket','report','maintenance','profile','account','alert')", name="workflow_kind_check"),
        UniqueConstraint("kind", "record_key", name="workflow_record_key_unique"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    kind: Mapped[str] = mapped_column(String(20), index=True)
    record_key: Mapped[str | None] = mapped_column(String(100), nullable=True)
    owner_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=True, index=True)
    owner_admin_id: Mapped[int | None] = mapped_column(ForeignKey("admins.id", ondelete="RESTRICT"), nullable=True, index=True)
    batch_id: Mapped[int | None] = mapped_column(ForeignKey("batches.id", ondelete="RESTRICT"), nullable=True, index=True)
    assignee_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=True)
    status: Mapped[str] = mapped_column(String(24), index=True)
    payload: Mapped[dict] = mapped_column(JSON, default=dict, server_default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())



class WorkspaceNotice(Base):
    __tablename__ = "workspace_notices"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    recipient_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=True)
    recipient_admin_id: Mapped[int | None] = mapped_column(ForeignKey("admins.id", ondelete="CASCADE"), nullable=True)
    kind: Mapped[str] = mapped_column(String(20))
    title: Mapped[str] = mapped_column(String(120))
    body: Mapped[str] = mapped_column(String(300))
    page: Mapped[str] = mapped_column(String(40))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AlertReceipt(Base):
    __tablename__ = "alert_receipts"
    recipient_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    alert_id: Mapped[int] = mapped_column(ForeignKey("alerts.id", ondelete="CASCADE"), primary_key=True)
    read_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AdminAlertReceipt(Base):
    __tablename__ = "admin_alert_receipts"
    recipient_admin_id: Mapped[int] = mapped_column(ForeignKey("admins.id", ondelete="CASCADE"), primary_key=True)
    alert_id: Mapped[int] = mapped_column(ForeignKey("alerts.id", ondelete="CASCADE"), primary_key=True)
    read_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class MobileReceipt(Base):
    """Private, short-lived replay guard. Never stores request bodies or tokens."""

    __tablename__ = "mobile_idempotency_keys"
    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    digest: Mapped[str] = mapped_column(String(64))
    result: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class ReportAttempt(Base):
    __tablename__ = "report_attempts"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    sender: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
