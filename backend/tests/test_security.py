"""Tests for CORS allowlists, rate limiting, TTL caching, and health responses."""

import asyncio
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi.testclient import TestClient

from app.core.config import (
    ALLOWED_CORS_HEADERS,
    ALLOWED_CORS_METHODS,
    Settings,
)
from app.core.security import (
    API_CONTENT_SECURITY_POLICY,
    AsyncTTLCache,
    DEV_DOCS_CONTENT_SECURITY_POLICY,
    HSTS_HEADER_VALUE,
    SECURITY_HEADER_FRAME_OPTIONS,
    SECURITY_HEADER_NOSNIFF,
    SECURITY_HEADER_PERMISSIONS_POLICY,
    SECURITY_HEADER_REFERRER_POLICY,
    SlidingWindowRateLimiter,
)
from app.main import create_app
from app.services import supabase as supabase_service


def make_settings(**overrides: object) -> Settings:
    defaults: dict[str, object] = {
        "_env_file": None,
        "app_env": "development",
        "cors_origins": "",
        "supabase_url": None,
        "supabase_key": None,
        "supabase_health_cache_ttl_seconds": 15.0,
        "supabase_health_rate_limit_requests": 3,
        "supabase_health_rate_limit_window_seconds": 60.0,
    }
    defaults.update(overrides)
    return Settings(**defaults)  # type: ignore[arg-type]


class TestCorsConfiguration(unittest.TestCase):
    def test_dev_allows_localhost_5173_and_explicit_allowlists(self) -> None:
        settings = make_settings(app_env="development")
        app = create_app(settings)
        client = TestClient(app)

        preflight = client.options(
            "/api/health",
            headers={
                "Origin": "http://localhost:5173",
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "Authorization, Content-Type",
            },
        )
        self.assertEqual(preflight.status_code, 200)
        self.assertEqual(
            preflight.headers.get("access-control-allow-origin"),
            "http://localhost:5173",
        )
        allow_methods = preflight.headers.get("access-control-allow-methods", "")
        self.assertNotIn("*", allow_methods)
        for method in ALLOWED_CORS_METHODS:
            self.assertIn(method, allow_methods)

        allow_headers = preflight.headers.get("access-control-allow-headers", "")
        self.assertNotIn("*", allow_headers)
        for header in ALLOWED_CORS_HEADERS:
            self.assertIn(header.lower(), allow_headers.lower())

    def test_dev_rejects_disallowed_method_and_header(self) -> None:
        app = create_app(make_settings(app_env="development"))
        client = TestClient(app)

        bad_method = client.options(
            "/api/health",
            headers={
                "Origin": "http://localhost:5173",
                "Access-Control-Request-Method": "TRACE",
            },
        )
        self.assertEqual(bad_method.status_code, 400)

        bad_header = client.options(
            "/api/health",
            headers={
                "Origin": "http://localhost:5173",
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "X-Disallowed-Header",
            },
        )
        self.assertEqual(bad_header.status_code, 400)

    def test_production_blocks_localhost_http_and_wildcards(self) -> None:
        settings = make_settings(
            app_env="production",
            cors_origins=(
                "http://localhost:5173,http://127.0.0.1:5173,"
                "http://lifeos.app,*,https://lifeos.app/"
            ),
        )
        self.assertEqual(settings.cors_origin_list, ["https://lifeos.app"])

        app = create_app(settings)
        client = TestClient(app)

        # Allowed HTTPS production origin
        ok = client.get("/api/health", headers={"Origin": "https://lifeos.app"})
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(
            ok.headers.get("access-control-allow-origin"),
            "https://lifeos.app",
        )

        # Localhost blocked in production
        local = client.get("/api/health", headers={"Origin": "http://localhost:5173"})
        self.assertEqual(local.status_code, 200)
        self.assertIsNone(local.headers.get("access-control-allow-origin"))

        # Plain HTTP blocked in production
        insecure = client.get("/api/health", headers={"Origin": "http://lifeos.app"})
        self.assertEqual(insecure.status_code, 200)
        self.assertIsNone(insecure.headers.get("access-control-allow-origin"))

    def test_production_with_empty_cors_origins_fails_closed(self) -> None:
        settings = make_settings(app_env="production", cors_origins="")
        self.assertEqual(settings.cors_origin_list, [])


class TestRateLimiterAndEndpoint(unittest.TestCase):
    def test_sliding_window_limiter_blocks_and_resets(self) -> None:
        now = 100.0
        limiter = SlidingWindowRateLimiter(
            max_requests=2,
            window_seconds=60.0,
            clock=lambda: now,
        )

        self.assertEqual(limiter.check("10.0.0.1"), (True, 0))
        self.assertEqual(limiter.check("10.0.0.1"), (True, 0))

        allowed, retry_after = limiter.check("10.0.0.1")
        self.assertFalse(allowed)
        self.assertGreaterEqual(retry_after, 1)

        # Different IP has an independent bucket.
        self.assertEqual(limiter.check("10.0.0.2"), (True, 0))

        # Advancing past the sliding window restores access.
        now = 161.0
        self.assertEqual(limiter.check("10.0.0.1"), (True, 0))

    def test_supabase_health_endpoint_enforces_rate_limit_and_preserves_format(self) -> None:
        settings = make_settings(
            supabase_health_rate_limit_requests=2,
            supabase_health_rate_limit_window_seconds=60.0,
        )
        app = create_app(settings)
        client = TestClient(app)

        first = client.get("/api/health/supabase")
        self.assertEqual(first.status_code, 503)
        self.assertEqual(
            first.json(),
            {
                "status": "not_configured",
                "service": "supabase",
                "configured": False,
                "connected": False,
                "message": "SUPABASE_URL and SUPABASE_KEY are not configured.",
            },
        )

        second = client.get("/api/health/supabase")
        self.assertEqual(second.status_code, 503)

        third = client.get("/api/health/supabase")
        self.assertEqual(third.status_code, 429)
        self.assertIn("retry-after", {k.lower() for k in third.headers.keys()})
        self.assertIn("Too many", third.json()["detail"])

    def test_basic_health_endpoint_format_and_no_secret_leak(self) -> None:
        fake_secret = "sb_publishable_test_should_never_appear_12345"
        settings = make_settings(
            app_env="production",
            supabase_url="https://demo-ref.supabase.co",
            supabase_key=fake_secret,
        )
        app = create_app(settings)
        client = TestClient(app)

        resp = client.get("/api/health")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(
            resp.json(),
            {
                "status": "ok",
                "service": "lifeos-backend",
                "version": "0.1.0",
                "environment": "production",
                "supabase_configured": True,
            },
        )
        self.assertNotIn(fake_secret, resp.text)
        self.assertNotIn("demo-ref.supabase.co", resp.text)


class TestSupabaseHealthTTLCache(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        supabase_service.reset_supabase_client()
        supabase_service.reset_supabase_health_cache()

    async def asyncTearDown(self) -> None:
        supabase_service.reset_supabase_client()
        supabase_service.reset_supabase_health_cache()

    async def test_ttl_cache_prevents_repeated_calls_and_expires(self) -> None:
        now = 10.0
        cache: AsyncTTLCache[tuple[int, dict[str, object]]] = AsyncTTLCache(
            clock=lambda: now
        )
        calls = 0

        async def loader() -> tuple[int, dict[str, object]]:
            nonlocal calls
            calls += 1
            return 200, {"status": "ok", "checks": {"http_status": 200}}

        res1 = await cache.get_or_load(15.0, loader)
        # Mutating returned copy must not pollute cached value.
        res1[1]["status"] = "tampered"

        res2 = await cache.get_or_load(15.0, loader)
        self.assertEqual(calls, 1)
        self.assertEqual(res2[1]["status"], "ok")

        # Coalescing concurrent cold misses triggers only one loader execution.
        cache.clear()
        calls = 0
        await asyncio.gather(*(cache.get_or_load(15.0, loader) for _ in range(5)))
        self.assertEqual(calls, 1)

        # After TTL expires, loader executes again.
        now = 26.0
        await cache.get_or_load(15.0, loader)
        self.assertEqual(calls, 2)

    async def test_service_uses_ttl_cache_and_preserves_response_payload(self) -> None:
        settings = make_settings(
            supabase_url="https://demo-ref.supabase.co",
            supabase_key="sb_publishable_fake_key_for_unit_test_000",
            supabase_health_cache_ttl_seconds=15.0,
        )

        mock_response = MagicMock(status_code=200)
        mock_get = AsyncMock(return_value=mock_response)
        mock_http_instance = AsyncMock()
        mock_http_instance.get = mock_get
        mock_http_cm = MagicMock()
        mock_http_cm.__aenter__ = AsyncMock(return_value=mock_http_instance)
        mock_http_cm.__aexit__ = AsyncMock(return_value=None)

        with (
            patch.object(supabase_service, "get_supabase_client", return_value=object()),
            patch.object(supabase_service.httpx, "AsyncClient", return_value=mock_http_cm),
        ):
            code1, body1 = await supabase_service.check_supabase_connectivity(settings)
            code2, body2 = await supabase_service.check_supabase_connectivity(settings)

        self.assertEqual(code1, 200)
        self.assertEqual(code2, 200)
        self.assertEqual(body1, body2)
        self.assertEqual(body1["status"], "ok")
        self.assertEqual(body1["connected"], True)
        self.assertEqual(body1["checks"]["sdk_initialized"], True)
        self.assertEqual(mock_get.await_count, 1)


class TestSecurityHeaders(unittest.TestCase):
    def _assert_base_headers(self, headers: object, expected_csp: str) -> None:
        normalized = {k.lower(): v for k, v in headers.items()}  # type: ignore[attr-defined]
        self.assertEqual(normalized.get("x-content-type-options"), SECURITY_HEADER_NOSNIFF)
        self.assertEqual(normalized.get("referrer-policy"), SECURITY_HEADER_REFERRER_POLICY)
        self.assertEqual(normalized.get("x-frame-options"), SECURITY_HEADER_FRAME_OPTIONS)
        self.assertEqual(normalized.get("permissions-policy"), SECURITY_HEADER_PERMISSIONS_POLICY)
        self.assertEqual(normalized.get("content-security-policy"), expected_csp)

    def test_development_http_and_https_include_headers_without_hsts(self) -> None:
        app = create_app(make_settings(app_env="development", trust_proxy_headers=True))

        for base_url in ("http://testserver", "https://testserver"):
            client = TestClient(app, base_url=base_url)
            resp = client.get("/api/health", headers={"X-Forwarded-Proto": "https"})
            self.assertEqual(resp.status_code, 200)
            self._assert_base_headers(resp.headers, API_CONTENT_SECURITY_POLICY)
            self.assertNotIn("strict-transport-security", {k.lower() for k in resp.headers})

    def test_production_hsts_only_on_https_and_respects_proxy_trust_flag(self) -> None:
        untrusted_app = create_app(
            make_settings(app_env="production", trust_proxy_headers=False)
        )

        # Production plain HTTP must NOT include HSTS, even with spoofed X-Forwarded-Proto.
        http_client = TestClient(untrusted_app, base_url="http://api.lifeos.test")
        http_resp = http_client.get("/api/health", headers={"X-Forwarded-Proto": "https"})
        self.assertEqual(http_resp.status_code, 200)
        self._assert_base_headers(http_resp.headers, API_CONTENT_SECURITY_POLICY)
        self.assertNotIn("strict-transport-security", {k.lower() for k in http_resp.headers})

        # Production genuine HTTPS MUST include HSTS.
        https_client = TestClient(untrusted_app, base_url="https://api.lifeos.test")
        https_resp = https_client.get("/api/health")
        self.assertEqual(https_resp.status_code, 200)
        self._assert_base_headers(https_resp.headers, API_CONTENT_SECURITY_POLICY)
        self.assertEqual(
            https_resp.headers.get("strict-transport-security"),
            HSTS_HEADER_VALUE,
        )

        # Trusted reverse proxy mode honors X-Forwarded-Proto: https in production only.
        trusted_app = create_app(
            make_settings(app_env="production", trust_proxy_headers=True)
        )
        proxied_client = TestClient(trusted_app, base_url="http://api.lifeos.test")
        proxied_https = proxied_client.get(
            "/api/health", headers={"X-Forwarded-Proto": "https, http"}
        )
        self.assertEqual(
            proxied_https.headers.get("strict-transport-security"),
            HSTS_HEADER_VALUE,
        )
        proxied_http = proxied_client.get(
            "/api/health", headers={"X-Forwarded-Proto": "http"}
        )
        self.assertNotIn(
            "strict-transport-security", {k.lower() for k in proxied_http.headers}
        )

    def test_headers_apply_to_cors_preflight_404_429_and_503_responses(self) -> None:
        settings = make_settings(
            app_env="production",
            cors_origins="https://lifeos.app",
            supabase_health_rate_limit_requests=1,
        )
        app = create_app(settings)
        client = TestClient(app, base_url="https://api.lifeos.test")

        # Allowed CORS preflight
        preflight_ok = client.options(
            "/api/health",
            headers={
                "Origin": "https://lifeos.app",
                "Access-Control-Request-Method": "GET",
            },
        )
        self.assertEqual(preflight_ok.status_code, 200)
        self.assertEqual(
            preflight_ok.headers.get("access-control-allow-origin"),
            "https://lifeos.app",
        )
        self._assert_base_headers(preflight_ok.headers, API_CONTENT_SECURITY_POLICY)
        self.assertEqual(
            preflight_ok.headers.get("strict-transport-security"),
            HSTS_HEADER_VALUE,
        )

        # Rejected CORS preflight (400)
        preflight_bad = client.options(
            "/api/health",
            headers={
                "Origin": "https://lifeos.app",
                "Access-Control-Request-Method": "TRACE",
            },
        )
        self.assertEqual(preflight_bad.status_code, 400)
        self._assert_base_headers(preflight_bad.headers, API_CONTENT_SECURITY_POLICY)

        # 404 Not Found
        not_found = client.get("/api/does-not-exist")
        self.assertEqual(not_found.status_code, 404)
        self._assert_base_headers(not_found.headers, API_CONTENT_SECURITY_POLICY)

        # 503 Not configured, then 429 Rate limited
        unconfigured = client.get("/api/health/supabase")
        self.assertEqual(unconfigured.status_code, 503)
        self._assert_base_headers(unconfigured.headers, API_CONTENT_SECURITY_POLICY)

        limited = client.get("/api/health/supabase")
        self.assertEqual(limited.status_code, 429)
        self._assert_base_headers(limited.headers, API_CONTENT_SECURITY_POLICY)

    def test_docs_csp_relaxed_only_in_non_production(self) -> None:
        dev_client = TestClient(create_app(make_settings(app_env="development")))
        dev_docs = dev_client.get("/docs")
        self.assertEqual(dev_docs.status_code, 200)
        self._assert_base_headers(dev_docs.headers, DEV_DOCS_CONTENT_SECURITY_POLICY)

        prod_client = TestClient(
            create_app(make_settings(app_env="production")),
            base_url="https://api.lifeos.test",
        )
        prod_docs = prod_client.get("/docs")
        self.assertEqual(prod_docs.status_code, 200)
        self._assert_base_headers(prod_docs.headers, API_CONTENT_SECURITY_POLICY)
        self.assertEqual(
            prod_docs.headers.get("strict-transport-security"),
            HSTS_HEADER_VALUE,
        )


if __name__ == "__main__":
    unittest.main()
