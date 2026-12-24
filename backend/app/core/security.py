"""Reusable security utilities: headers middleware, rate limiter, and TTL cache."""

import asyncio
from collections import deque
from collections.abc import Awaitable, Callable
import copy
import math
import threading
import time
from typing import Any, TypeVar

from fastapi import Request

T = TypeVar("T")

SECURITY_HEADER_NOSNIFF = "nosniff"
SECURITY_HEADER_REFERRER_POLICY = "strict-origin-when-cross-origin"
SECURITY_HEADER_FRAME_OPTIONS = "DENY"
SECURITY_HEADER_PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=()"
HSTS_HEADER_VALUE = "max-age=31536000; includeSubDomains"

API_CONTENT_SECURITY_POLICY = (
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
)
DEV_DOCS_CONTENT_SECURITY_POLICY = (
    "default-src 'self'; "
    "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
    "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
    "img-src 'self' data: https://fastapi.tiangolo.com; "
    "font-src 'self' https://cdn.jsdelivr.net; "
    "connect-src 'self'; "
    "frame-ancestors 'none'; "
    "base-uri 'self'"
)
_DEV_DOCS_PATHS = frozenset({"/docs", "/docs/oauth2-redirect", "/redoc"})


def _get_scope_header(scope: dict[str, Any], header_name: bytes) -> str | None:
    target = header_name.lower()
    for raw_name, raw_value in scope.get("headers") or ():
        if raw_name.lower() == target:
            return raw_value.decode("latin-1")
    return None


def is_https_request(scope: dict[str, Any], *, trust_proxy_headers: bool) -> bool:
    """Detect HTTPS without trusting spoofable forwarding headers by default."""
    if str(scope.get("scheme", "")).lower() == "https":
        return True
    if trust_proxy_headers:
        forwarded_proto = _get_scope_header(scope, b"x-forwarded-proto")
        if forwarded_proto:
            first_hop = forwarded_proto.split(",", 1)[0].strip().lower()
            return first_hop == "https"
    return False


def build_security_headers(
    scope: dict[str, Any],
    *,
    is_production: bool,
    trust_proxy_headers: bool = False,
) -> list[tuple[bytes, bytes]]:
    """Build HTTP security headers for FastAPI responses."""
    path = str(scope.get("path", ""))
    csp = (
        DEV_DOCS_CONTENT_SECURITY_POLICY
        if (not is_production and path in _DEV_DOCS_PATHS)
        else API_CONTENT_SECURITY_POLICY
    )
    headers: list[tuple[bytes, bytes]] = [
        (b"x-content-type-options", SECURITY_HEADER_NOSNIFF.encode("latin-1")),
        (b"referrer-policy", SECURITY_HEADER_REFERRER_POLICY.encode("latin-1")),
        (b"x-frame-options", SECURITY_HEADER_FRAME_OPTIONS.encode("latin-1")),
        (b"content-security-policy", csp.encode("latin-1")),
        (b"permissions-policy", SECURITY_HEADER_PERMISSIONS_POLICY.encode("latin-1")),
    ]
    if is_production and is_https_request(scope, trust_proxy_headers=trust_proxy_headers):
        headers.append((b"strict-transport-security", HSTS_HEADER_VALUE.encode("latin-1")))
    return headers


class SecurityHeadersMiddleware:
    """Pure ASGI middleware that applies security headers to every HTTP response."""

    def __init__(
        self,
        app: Callable[..., Awaitable[None]],
        *,
        is_production: bool,
        trust_proxy_headers: bool = False,
    ) -> None:
        self.app = app
        self.is_production = is_production
        self.trust_proxy_headers = trust_proxy_headers

    async def __call__(
        self,
        scope: dict[str, Any],
        receive: Callable[[], Awaitable[dict[str, Any]]],
        send: Callable[[dict[str, Any]], Awaitable[None]],
    ) -> None:
        if scope.get("type") != "http":
            await self.app(scope, receive, send)
            return

        enforced = build_security_headers(
            scope,
            is_production=self.is_production,
            trust_proxy_headers=self.trust_proxy_headers,
        )
        enforced_names = {name for name, _ in enforced}

        async def send_with_security_headers(message: dict[str, Any]) -> None:
            if message.get("type") == "http.response.start":
                existing = [
                    (name, value)
                    for name, value in (message.get("headers") or ())
                    if name.lower() not in enforced_names
                ]
                existing.extend(enforced)
                message = {**message, "headers": existing}
            await send(message)

        await self.app(scope, receive, send_with_security_headers)


def get_client_identifier(request: Request) -> str:
    """Return the direct peer IP address for rate-limiting without trusting spoofed headers."""
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter with bounded key capacity."""

    def __init__(
        self,
        max_requests: int,
        window_seconds: float,
        *,
        max_keys: int = 4096,
        clock: Callable[[], float] | None = None,
    ) -> None:
        self.max_requests = max(1, max_requests)
        self.window_seconds = max(1.0, float(window_seconds))
        self.max_keys = max(16, max_keys)
        self._clock = clock or time.monotonic
        self._lock = threading.Lock()
        self._buckets: dict[str, deque[float]] = {}

    def check(self, client_key: str) -> tuple[bool, int]:
        """Record a request if allowed; return (allowed, retry_after_seconds)."""
        now = self._clock()
        cutoff = now - self.window_seconds

        with self._lock:
            self._prune_expired(cutoff)

            bucket = self._buckets.get(client_key)
            if bucket is None:
                if len(self._buckets) >= self.max_keys:
                    oldest_key = next(iter(self._buckets))
                    del self._buckets[oldest_key]
                bucket = deque()
                self._buckets[client_key] = bucket

            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= self.max_requests:
                retry_after = max(1, math.ceil(self.window_seconds - (now - bucket[0])))
                return False, retry_after

            bucket.append(now)
            return True, 0

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()

    def _prune_expired(self, cutoff: float) -> None:
        stale_keys = [
            key
            for key, timestamps in self._buckets.items()
            if not timestamps or timestamps[-1] <= cutoff
        ]
        for key in stale_keys:
            del self._buckets[key]


class AsyncTTLCache[V]:
    """Async-safe single-entry TTL cache that coalesces concurrent cold misses."""

    def __init__(self, clock: Callable[[], float] | None = None) -> None:
        self._clock = clock or time.monotonic
        self._value: V | None = None
        self._expires_at: float = 0.0
        self._lock: asyncio.Lock | None = None
        self._lock_loop: asyncio.AbstractEventLoop | None = None

    def _get_lock(self) -> asyncio.Lock:
        loop = asyncio.get_running_loop()
        if self._lock is None or self._lock_loop is not loop:
            self._lock = asyncio.Lock()
            self._lock_loop = loop
        return self._lock

    async def get_or_load(
        self,
        ttl_seconds: float,
        loader: Callable[[], Awaitable[V]],
        *,
        force_refresh: bool = False,
    ) -> V:
        if ttl_seconds <= 0:
            return copy.deepcopy(await loader())

        now = self._clock()
        if not force_refresh and self._value is not None and now < self._expires_at:
            return copy.deepcopy(self._value)

        async with self._get_lock():
            now = self._clock()
            if not force_refresh and self._value is not None and now < self._expires_at:
                return copy.deepcopy(self._value)

            fresh = await loader()
            self._value = copy.deepcopy(fresh)
            self._expires_at = self._clock() + ttl_seconds
            return copy.deepcopy(self._value)

    def clear(self) -> None:
        self._value = None
        self._expires_at = 0.0
