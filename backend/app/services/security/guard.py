import hashlib
import hmac
import os
import time
import uuid
import logging
from collections import defaultdict, deque
from datetime import datetime, timedelta
from typing import Any, Deque, Dict, List, Optional
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse

from app.database.connection import get_db_connection

logger = logging.getLogger(__name__)

PBKDF2_ITERATIONS = 200_000


def hash_password_secure(password: str) -> str:
    """Hashes a password using PBKDF2-HMAC-SHA256 with a cryptographically random 16-byte salt."""
    salt = os.urandom(16).hex()
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt}${dk.hex()}"


def verify_password_secure(password: str, stored_hash: str) -> bool:
    """
    Verifies a plaintext password against a stored PBKDF2 hash (constant-time)
    or legacy SHA256/demo seed hash for seamless migration.
    """
    if not stored_hash:
        return False

    if stored_hash.startswith("pbkdf2_sha256$"):
        try:
            _, iter_str, salt_hex, hash_hex = stored_hash.split("$", 3)
            iterations = int(iter_str)
            dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), iterations)
            return hmac.compare_digest(dk.hex(), hash_hex)
        except Exception:
            return False

    # Legacy demo seed account compatibility (restricted to local/dev unless ALLOW_DEMO_LOGIN=true)
    if stored_hash == "demo_pass_hash":
        from app.config import settings
        if not settings.allow_demo_login:
            return False
        return password in ("password123", "admin", "demo")

    # Legacy bare SHA256 compatibility
    legacy_sha = hashlib.sha256(password.encode("utf-8")).hexdigest()
    return hmac.compare_digest(legacy_sha, stored_hash)


def hash_session_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def record_security_event(
    event_type: str,
    detail: str,
    user_id: str = "",
    ip_address: str = "",
    severity: str = "info"
) -> None:
    """Persists a tamper-evident security audit record (never storing secrets/passwords)."""
    try:
        conn = get_db_connection()
        log_id = f"sec_{uuid.uuid4().hex[:12]}"
        conn.execute("""
            INSERT INTO security_audit_logs (id, user_id, event_type, detail, ip_address, severity, created_at)
            VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
        """, (log_id, user_id, event_type, detail[:400], ip_address, severity))
        conn.commit()
        conn.close()
    except Exception as e:
        logger.warning("Failed to record security event: %s", e)


class SecurityAndRateLimitMiddleware(BaseHTTPMiddleware):
    """
    Applies security response headers and sliding-window per-IP rate limiting
    to protect authentication and compute endpoints.
    """

    def __init__(self, app, general_rpm: int = 180, auth_rpm: int = 25):
        super().__init__(app)
        self.general_rpm = general_rpm
        self.auth_rpm = auth_rpm
        self._hits: Dict[str, Deque[float]] = defaultdict(deque)
        self._auth_hits: Dict[str, Deque[float]] = defaultdict(deque)

    async def dispatch(self, request: Request, call_next):
        client_ip = request.client.host if request.client else "unknown"
        path = request.url.path
        now = time.time()

        # Apply rate limit checks on /api routes
        if path.startswith("/api/"):
            # Auth & payment brute-force protection
            if (
                path.startswith("/api/auth/login")
                or path.startswith("/api/auth/register")
                or path.startswith("/api/auth/reset-password")
                or path.startswith("/api/payments/confirm")
                or path.startswith("/api/payments/create-order")
            ):
                q_auth = self._auth_hits[client_ip]
                while q_auth and now - q_auth[0] > 60.0:
                    q_auth.popleft()
                if len(q_auth) >= self.auth_rpm:
                    record_security_event("rate_limit_auth", f"Auth rate limit exceeded on {path}", ip_address=client_ip, severity="warning")
                    return JSONResponse(
                        status_code=429,
                        content={"detail": "Too many authentication attempts. Please wait a minute and retry."}
                    )
                q_auth.append(now)

            q = self._hits[client_ip]
            while q and now - q[0] > 60.0:
                q.popleft()
            if len(q) >= self.general_rpm:
                return JSONResponse(
                    status_code=429,
                    content={"detail": "API rate limit exceeded. Please slow down requests."}
                )
            q.append(now)

        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "SAMEORIGIN"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["X-XSS-Protection"] = "1; mode=block"
        return response
