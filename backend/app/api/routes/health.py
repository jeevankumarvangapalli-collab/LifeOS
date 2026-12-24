"""Health and dependency readiness routes."""

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from app.core.config import Settings, get_settings
from app.core.security import SlidingWindowRateLimiter, get_client_identifier
from app.services.supabase import check_supabase_connectivity

router = APIRouter(prefix="/health", tags=["Health"])


def _resolve_settings(request: Request) -> Settings:
    app_settings = getattr(request.app.state, "settings", None)
    return app_settings if isinstance(app_settings, Settings) else get_settings()


@router.get("")
async def health_check(request: Request) -> dict[str, object]:
    """Basic API liveness endpoint without exposing secrets."""
    settings = _resolve_settings(request)
    return {
        "status": "ok",
        "service": "lifeos-backend",
        "version": settings.app_version,
        "environment": settings.app_env,
        "supabase_configured": settings.is_supabase_configured,
    }


@router.get("/supabase")
async def supabase_health_check(request: Request) -> JSONResponse:
    """Rate-limited, TTL-cached Supabase connectivity check."""
    settings = _resolve_settings(request)
    limiter = getattr(request.app.state, "supabase_health_limiter", None)

    if isinstance(limiter, SlidingWindowRateLimiter):
        allowed, retry_after = limiter.check(get_client_identifier(request))
        if not allowed:
            return JSONResponse(
                status_code=429,
                headers={"Retry-After": str(retry_after)},
                content={
                    "detail": "Too many Supabase health check requests. Please try again later."
                },
            )

    status_code, payload = await check_supabase_connectivity(settings)
    return JSONResponse(status_code=status_code, content=payload)
