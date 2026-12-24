"""FastAPI application entry point for LifeOS backend."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import health
from app.core.config import (
    ALLOWED_CORS_HEADERS,
    ALLOWED_CORS_METHODS,
    Settings,
    get_settings,
)
from app.core.security import SecurityHeadersMiddleware, SlidingWindowRateLimiter
from app.services.supabase import SupabaseServiceError, get_supabase_client

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
# Prevent httpx/httpcore from logging configured Supabase URLs at INFO level.
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)
logger = logging.getLogger(__name__)


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build and configure the FastAPI application."""
    cfg = settings or get_settings()

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        """Initialize optional integrations on startup without leaking credentials."""
        logger.info("Starting %s (env=%s).", cfg.app_name, cfg.app_env)
        if cfg.is_supabase_configured:
            try:
                get_supabase_client(cfg)
            except SupabaseServiceError as exc:
                logger.warning("Startup Supabase initialization skipped: %s", exc.message)
        else:
            logger.info("Supabase credentials not configured; client initialization skipped.")
        yield
        logger.info("Shutting down %s.", cfg.app_name)

    application = FastAPI(
        title=cfg.app_name,
        version=cfg.app_version,
        lifespan=lifespan,
    )
    application.state.settings = cfg
    application.state.supabase_health_limiter = SlidingWindowRateLimiter(
        max_requests=cfg.supabase_health_rate_limit_requests,
        window_seconds=cfg.supabase_health_rate_limit_window_seconds,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origin_list,
        allow_credentials=True,
        allow_methods=list(ALLOWED_CORS_METHODS),
        allow_headers=list(ALLOWED_CORS_HEADERS),
    )
    # Added after CORSMiddleware so it wraps outermost and protects CORS, 4xx, and 5xx responses.
    application.add_middleware(
        SecurityHeadersMiddleware,
        is_production=cfg.is_production,
        trust_proxy_headers=cfg.trust_proxy_headers,
    )

    @application.exception_handler(SupabaseServiceError)
    async def supabase_error_handler(
        _request: Request,
        exc: SupabaseServiceError,
    ) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.message},
        )

    @application.exception_handler(Exception)
    async def unhandled_exception_handler(
        _request: Request,
        exc: Exception,
    ) -> JSONResponse:
        logger.error("Unhandled request error (error_type=%s).", type(exc).__name__)
        return JSONResponse(
            status_code=500,
            content={"detail": "Internal server error."},
        )

    application.include_router(health.router, prefix="/api")
    return application


app = create_app()
