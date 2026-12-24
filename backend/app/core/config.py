"""Application settings loaded securely from backend/.env."""

from functools import lru_cache
import json
from pathlib import Path
from urllib.parse import urlparse

from dotenv import load_dotenv
from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
ENV_FILE = BACKEND_DIR / ".env"

# Load backend/.env if present without overriding explicit process env vars.
load_dotenv(dotenv_path=ENV_FILE, override=False)

DEV_CORS_ORIGINS: tuple[str, ...] = (
    "http://localhost:5173",
    "http://127.0.0.1:5173",
)

ALLOWED_CORS_METHODS: tuple[str, ...] = (
    "GET",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "OPTIONS",
)

ALLOWED_CORS_HEADERS: tuple[str, ...] = (
    "Authorization",
    "Content-Type",
    "Accept",
    "Origin",
    "X-Requested-With",
)

_LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1", "::1", "0.0.0.0"})

_PLACEHOLDER_MARKERS = (
    "your-project",
    "your_project",
    "your-supabase",
    "your_supabase",
    "your-anon-key",
    "your_anon_key",
    "placeholder",
    "example.com",
    "replace-me",
    "replace_me",
)


def _looks_like_placeholder(value: str) -> bool:
    lowered = value.strip().lower()
    return any(marker in lowered for marker in _PLACEHOLDER_MARKERS)


def _parse_raw_origins(raw: str) -> list[str]:
    trimmed = raw.strip()
    if not trimmed:
        return []
    if trimmed.startswith("["):
        try:
            parsed = json.loads(trimmed)
            if isinstance(parsed, list):
                return [str(origin).strip().rstrip("/") for origin in parsed if str(origin).strip()]
        except json.JSONDecodeError:
            return []
    return [origin.strip().rstrip("/") for origin in trimmed.split(",") if origin.strip()]


def _is_valid_origin(origin: str, *, allow_localhost: bool, require_https: bool) -> bool:
    if not origin or "*" in origin:
        return False
    parsed = urlparse(origin)
    if not parsed.netloc or parsed.path not in {"", "/"} or parsed.query or parsed.fragment:
        return False
    scheme = parsed.scheme.lower()
    if require_https and scheme != "https":
        return False
    if not require_https and scheme not in {"http", "https"}:
        return False
    hostname = (parsed.hostname or "").lower()
    if not hostname:
        return False
    if not allow_localhost and hostname in _LOCAL_HOSTS:
        return False
    return True


class Settings(BaseSettings):
    """Typed runtime configuration with SecretStr masking for credentials."""

    model_config = SettingsConfigDict(
        env_file=ENV_FILE,
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = Field(default="LifeOS API")
    app_env: str = Field(default="development")
    app_version: str = Field(default="0.1.0")
    # Configured explicitly per environment. Dev automatically allows localhost:5173.
    # Production requires explicit HTTPS non-localhost origins (fail-closed if empty).
    cors_origins: str = Field(default="")
    supabase_url: str | None = Field(default=None)
    supabase_key: SecretStr | None = Field(default=None)
    supabase_timeout_seconds: float = Field(default=5.0, ge=1.0, le=30.0)
    supabase_health_cache_ttl_seconds: float = Field(default=15.0, ge=0.0, le=300.0)
    supabase_health_rate_limit_requests: int = Field(default=10, ge=1, le=600)
    supabase_health_rate_limit_window_seconds: float = Field(default=60.0, ge=1.0, le=3600.0)
    # Only set True when deployed behind a trusted TLS-terminating reverse proxy
    # that overwrites X-Forwarded-Proto on every inbound request.
    trust_proxy_headers: bool = Field(default=False)

    @property
    def is_development(self) -> bool:
        return self.app_env.strip().lower() == "development"

    @property
    def is_production(self) -> bool:
        return self.app_env.strip().lower() == "production"

    @property
    def cors_origin_list(self) -> list[str]:
        """Return validated, environment-scoped CORS origins without wildcards."""
        allow_localhost = self.is_development
        require_https = self.is_production

        candidates: list[str] = []
        if allow_localhost:
            candidates.extend(DEV_CORS_ORIGINS)
        candidates.extend(_parse_raw_origins(self.cors_origins))

        result: list[str] = []
        seen: set[str] = set()
        for origin in candidates:
            normalized = origin.strip().rstrip("/")
            if (
                normalized not in seen
                and _is_valid_origin(
                    normalized,
                    allow_localhost=allow_localhost,
                    require_https=require_https,
                )
            ):
                seen.add(normalized)
                result.append(normalized)
        return result

    @property
    def supabase_config_issue(self) -> str | None:
        """Return a sanitized reason when Supabase credentials are incomplete/invalid."""
        url = (self.supabase_url or "").strip()
        key = (
            self.supabase_key.get_secret_value().strip()
            if self.supabase_key is not None
            else ""
        )

        if not url and not key:
            return "SUPABASE_URL and SUPABASE_KEY are not configured."
        if not url:
            return "SUPABASE_URL is not configured."
        if not key:
            return "SUPABASE_KEY is not configured."
        if _looks_like_placeholder(url) or _looks_like_placeholder(key):
            return "Supabase credentials appear to contain placeholder values."

        parsed = urlparse(url)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            return "SUPABASE_URL must be a valid HTTP or HTTPS URL."

        return None

    @property
    def is_supabase_configured(self) -> bool:
        """True only when both URL and key are present and structurally valid."""
        return self.supabase_config_issue is None


@lru_cache
def get_settings() -> Settings:
    """Return cached Settings instance."""
    return Settings()
