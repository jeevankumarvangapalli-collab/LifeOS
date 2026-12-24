"""Lazy Supabase SDK client management and cached sanitized connectivity checks."""

import logging
import threading

import httpx
from supabase import Client, create_client

from app.core.config import Settings, get_settings
from app.core.security import AsyncTTLCache

logger = logging.getLogger(__name__)


class SupabaseServiceError(Exception):
    """Sanitized error raised when Supabase client setup or operations fail."""

    def __init__(self, message: str, status_code: int = 503) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


_client_lock = threading.Lock()
_supabase_client: Client | None = None
_health_cache: AsyncTTLCache[tuple[int, dict[str, object]]] = AsyncTTLCache()


def reset_supabase_client() -> None:
    """Clear the cached Supabase client (useful for tests)."""
    global _supabase_client
    with _client_lock:
        _supabase_client = None


def reset_supabase_health_cache() -> None:
    """Clear the cached Supabase health probe result (useful for tests)."""
    _health_cache.clear()


def get_supabase_client(settings: Settings | None = None) -> Client | None:
    """Initialize and return the Supabase client only when credentials are configured."""
    global _supabase_client
    cfg = settings or get_settings()

    if not cfg.is_supabase_configured:
        return None

    with _client_lock:
        if _supabase_client is not None:
            return _supabase_client

        url = (cfg.supabase_url or "").strip().rstrip("/")
        key = cfg.supabase_key.get_secret_value().strip() if cfg.supabase_key else ""
        try:
            _supabase_client = create_client(url, key)
            logger.info("Supabase client initialized.")
            return _supabase_client
        except Exception as exc:
            logger.error(
                "Supabase client initialization failed (error_type=%s).",
                type(exc).__name__,
            )
            raise SupabaseServiceError(
                "Supabase client could not be initialized with the current configuration."
            ) from None


async def _probe_supabase_health(cfg: Settings) -> tuple[int, dict[str, object]]:
    try:
        client = get_supabase_client(cfg)
    except SupabaseServiceError as exc:
        return (
            exc.status_code,
            {
                "status": "error",
                "service": "supabase",
                "configured": True,
                "connected": False,
                "message": exc.message,
            },
        )

    if client is None:
        return (
            503,
            {
                "status": "not_configured",
                "service": "supabase",
                "configured": False,
                "connected": False,
                "message": "Supabase client is not configured.",
            },
        )

    base_url = (cfg.supabase_url or "").strip().rstrip("/")
    api_key = cfg.supabase_key.get_secret_value().strip() if cfg.supabase_key else ""
    headers = {"apikey": api_key}

    try:
        async with httpx.AsyncClient(timeout=cfg.supabase_timeout_seconds) as http:
            auth_response = await http.get(f"{base_url}/auth/v1/health", headers=headers)
    except httpx.TimeoutException:
        logger.warning("Supabase connectivity check timed out.")
        return (
            503,
            {
                "status": "unreachable",
                "service": "supabase",
                "configured": True,
                "connected": False,
                "message": "Connection to Supabase timed out.",
            },
        )
    except httpx.ConnectError:
        logger.warning("Supabase connectivity check could not establish connection.")
        return (
            503,
            {
                "status": "unreachable",
                "service": "supabase",
                "configured": True,
                "connected": False,
                "message": "Could not reach the configured Supabase host.",
            },
        )
    except Exception as exc:
        logger.error(
            "Unexpected error during Supabase connectivity check (error_type=%s).",
            type(exc).__name__,
        )
        return (
            503,
            {
                "status": "error",
                "service": "supabase",
                "configured": True,
                "connected": False,
                "message": "Supabase connectivity check failed unexpectedly.",
            },
        )

    if auth_response.status_code == 200:
        return (
            200,
            {
                "status": "ok",
                "service": "supabase",
                "configured": True,
                "connected": True,
                "message": "Supabase Auth health endpoint responded successfully.",
                "checks": {
                    "sdk_initialized": True,
                    "auth_health": "ok",
                    "http_status": auth_response.status_code,
                },
            },
        )

    if auth_response.status_code in {401, 403}:
        return (
            503,
            {
                "status": "unauthorized",
                "service": "supabase",
                "configured": True,
                "connected": False,
                "message": "Supabase rejected the configured API key.",
                "checks": {
                    "sdk_initialized": True,
                    "auth_health": "rejected",
                    "http_status": auth_response.status_code,
                },
            },
        )

    return (
        503,
        {
            "status": "error",
            "service": "supabase",
            "configured": True,
            "connected": False,
            "message": "Supabase health endpoint returned an unexpected status.",
            "checks": {
                "sdk_initialized": True,
                "auth_health": "unexpected_status",
                "http_status": auth_response.status_code,
            },
        },
    )


async def check_supabase_connectivity(
    settings: Settings | None = None,
    *,
    force_refresh: bool = False,
) -> tuple[int, dict[str, object]]:
    """Verify Supabase SDK setup and live reachability with short TTL caching.

    Uses Supabase's Auth health endpoint (`/auth/v1/health`) so connectivity can be
    tested before any database tables or authentication flows exist. Never exposes
    credentials or project URLs in responses or logs.
    """
    cfg = settings or get_settings()
    config_issue = cfg.supabase_config_issue

    if config_issue is not None:
        return (
            503,
            {
                "status": "not_configured",
                "service": "supabase",
                "configured": False,
                "connected": False,
                "message": config_issue,
            },
        )

    return await _health_cache.get_or_load(
        cfg.supabase_health_cache_ttl_seconds,
        lambda: _probe_supabase_health(cfg),
        force_refresh=force_refresh,
    )
