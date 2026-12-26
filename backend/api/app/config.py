"""Application configuration loaded from environment variables."""

from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


def _find_repo_root(module_file: str | Path = __file__) -> Path:
    """Support both a source checkout and the shallow /app container layout."""
    current = Path(module_file).resolve()
    for parent in current.parents:
        if (parent / ".git").exists() or (parent / "compose.yaml").exists():
            return parent
    return current.parent.parent


REPOSITORY_ROOT = _find_repo_root()


class Settings(BaseSettings):
    """Runtime settings for database, Supabase Auth, and the frontend."""

    database_url: str = "sqlite+pysqlite:///:memory:"
    app_env: str = "production"
    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_service_role_key: str = ""
    frontend_url: str = "http://localhost:5173"
    admin_frontend_url: str = "http://localhost:5174"
    allowed_origins: str = ""
    google_smtp_email: str = ""
    google_app_password: str = ""
    smtp_host: str = "smtp.gmail.com"
    smtp_port: int = 587
    sms_provider: str = "disabled"
    textbee_api_key: str = ""
    textbee_device_id: str = ""
    textbee_sim_slot: int | None = None
    iprogsms_api_token: str = ""
    mqtt_enabled: bool = True
    mobile_supervised_irrigation: bool = False
    # The API also requires the database callback guard before advertising Google.
    mobile_google_existing_only: bool = True
    mobile_min_clean_percent: int = Field(default=20, ge=1, le=100)
    mobile_max_waste_percent: int = Field(default=80, ge=0, lt=100)
    mqtt_broker_url: str = "wss://k11f016c.ala.asia-southeast1.emqxsl.com:8084/mqtt"
    mqtt_username: str = ""
    mqtt_password: str = ""
    # Firmware label; the backend uses a distinct, suffixed MQTT client ID.
    device_id: str = Field(default="", max_length=64, pattern=r"^[A-Za-z0-9:_-]*$")
    mqtt_stale_seconds: int = Field(default=30, ge=5, le=3600)

    model_config = SettingsConfigDict(
        env_file=REPOSITORY_ROOT / ".env",
        env_file_encoding="utf-8-sig",
        extra="ignore",
    )

    @property
    def clean_google_app_password(self) -> str:
        """Strip internal spaces and whitespace from the 16-character Google App Password."""
        return self.google_app_password.replace(" ", "").strip()

    def cors_allowed_origins(self) -> list[str]:
        """Return explicit CORS origins without wildcard subdomains."""
        candidates: list[str] = []
        for raw in self.allowed_origins.split(","):
            cleaned = raw.strip().rstrip("/")
            if cleaned and cleaned != "*":
                candidates.append(cleaned)
        for fallback in (self.frontend_url, self.admin_frontend_url):
            cleaned = fallback.strip().rstrip("/")
            if cleaned and cleaned != "*":
                candidates.append(cleaned)
        if self.app_env.strip().lower() == "development":
            candidates.extend(
                [
                    "http://localhost:5173",
                    "http://127.0.0.1:5173",
                    "http://localhost:5174",
                    "http://127.0.0.1:5174",
                ]
            )
        seen: set[str] = set()
        origins: list[str] = []
        for origin in candidates:
            if origin not in seen:
                seen.add(origin)
                origins.append(origin)
        return origins


settings = Settings()
