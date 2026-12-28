import secrets
import uuid
import logging
from typing import List, Optional
from datetime import datetime, timedelta
from fastapi import APIRouter, HTTPException, Header, Request, Query
from pydantic import BaseModel, Field

from app.database.connection import get_db_connection
from app.services.security.guard import (
    hash_password_secure,
    verify_password_secure,
    hash_session_token,
    record_security_event,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/auth", tags=["Authentication & Sessions"])

SESSION_DURATION_DAYS = 7


class LoginRequest(BaseModel):
    email: str
    password: str


class RegisterRequest(BaseModel):
    name: str
    email: str
    password: str


class ChangePasswordRequest(BaseModel):
    user_id: str = Field(default="usr_default_aarav")
    current_password: str
    new_password: str = Field(..., min_length=6)


class ResetPasswordRequest(BaseModel):
    email: str
    new_password: str = Field(..., min_length=6)


class UpdateProfileRequest(BaseModel):
    user_id: str = Field(default="usr_default_aarav")
    name: str = Field(..., min_length=1)


class AuthUser(BaseModel):
    id: str
    name: str
    email: str
    tier: str
    avatar_url: Optional[str] = None
    token: str


def _create_session(user_id: str, req: Optional[Request] = None) -> str:
    raw_token = f"nctok_{secrets.token_urlsafe(32)}"
    tok_hash = hash_session_token(raw_token)
    sess_id = f"sess_{uuid.uuid4().hex[:12]}"
    expires = (datetime.now() + timedelta(days=SESSION_DURATION_DAYS)).isoformat()
    ip_addr = req.client.host if req and req.client else "127.0.0.1"
    ua = (req.headers.get("user-agent", "")[:180]) if req else ""

    conn = get_db_connection()
    conn.execute("""
        INSERT INTO user_sessions (id, user_id, token_hash, user_agent, ip_address, expires_at, revoked, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 0, datetime('now'))
    """, (sess_id, user_id, tok_hash, ua, ip_addr, expires))
    conn.commit()
    conn.close()
    return raw_token


def _resolve_token_from_request(token: Optional[str], authorization: Optional[str]) -> Optional[str]:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization.split(" ", 1)[1].strip()
    return token


@router.post("/login", response_model=AuthUser)
def login(req: LoginRequest, request: Request):
    """Authenticates user with salted PBKDF2 verification and creates a persisted session token."""
    email_clean = req.email.strip().lower()
    ip_addr = request.client.host if request.client else ""
    conn = get_db_connection()
    row = conn.execute("SELECT * FROM users WHERE LOWER(email) = ?", (email_clean,)).fetchone()

    # Preserve single-user / demo bootstrapping if seeded accounts haven't registered yet
    if not row:
        if email_clean in ["aarav@neurachat.ai", "guest@neurachat.ai", "demo@neurachat.ai", "user@example.com"]:
            usr_id = f"usr_{uuid.uuid4().hex[:10]}"
            name = "Aarav Sharma" if "aarav" in email_clean else "Demo User"
            hashed = hash_password_secure(req.password or "password123")
            now = datetime.now().isoformat()
            conn.execute("""
                INSERT INTO users (id, name, email, password_hash, avatar_url, tier, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            """, (usr_id, name, email_clean, hashed, "", "standard", now))
            conn.commit()
            row = conn.execute("SELECT * FROM users WHERE id = ?", (usr_id,)).fetchone()
        else:
            conn.close()
            record_security_event("login_failed", f"Unknown email login attempt: {email_clean}", ip_address=ip_addr, severity="warning")
            raise HTTPException(status_code=401, detail="Invalid email or password.")

    if not verify_password_secure(req.password, row["password_hash"]):
        conn.close()
        record_security_event("login_failed", f"Invalid password for {email_clean}", user_id=row["id"], ip_address=ip_addr, severity="warning")
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    # Auto-upgrade legacy hashes to PBKDF2 on successful login
    if not str(row["password_hash"]).startswith("pbkdf2_sha256$"):
        upgraded = hash_password_secure(req.password)
        conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (upgraded, row["id"]))
        conn.commit()

    billing = conn.execute("SELECT tier FROM billing_accounts WHERE user_id = 'user_default'").fetchone()
    tier = billing["tier"] if billing else row["tier"]
    conn.close()

    token = _create_session(row["id"], request)
    record_security_event("login_success", f"User {row['email']} signed in", user_id=row["id"], ip_address=ip_addr)

    return AuthUser(
        id=row["id"],
        name=row["name"],
        email=row["email"],
        tier=tier,
        avatar_url=row["avatar_url"],
        token=token
    )


@router.post("/register", response_model=AuthUser)
def register(req: RegisterRequest, request: Request):
    """Registers a new account with salted PBKDF2 password hashing."""
    name_clean = req.name.strip()
    email_clean = req.email.strip().lower()
    ip_addr = request.client.host if request.client else ""

    if not name_clean:
        raise HTTPException(status_code=400, detail="Name cannot be empty.")
    if "@" not in email_clean or "." not in email_clean:
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    if len(req.password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters for security.")

    conn = get_db_connection()
    existing = conn.execute("SELECT id FROM users WHERE LOWER(email) = ?", (email_clean,)).fetchone()
    if existing:
        conn.close()
        raise HTTPException(status_code=400, detail="An account with this email already exists.")

    usr_id = f"usr_{uuid.uuid4().hex[:10]}"
    hashed = hash_password_secure(req.password)
    now = datetime.now().isoformat()

    conn.execute("""
        INSERT INTO users (id, name, email, password_hash, avatar_url, tier, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    """, (usr_id, name_clean, email_clean, hashed, "", "standard", now))

    conn.execute("""
        INSERT OR IGNORE INTO billing_accounts (user_id, tier, credit_balance_usd, tokens_used_total, tokens_remaining, active_since, updated_at)
        VALUES ('user_default', 'standard', 5.00, 0, 2500000, ?, ?)
    """, (now, now))
    conn.commit()
    conn.close()

    token = _create_session(usr_id, request)
    record_security_event("user_registered", f"New user registered: {email_clean}", user_id=usr_id, ip_address=ip_addr)

    return AuthUser(
        id=usr_id,
        name=name_clean,
        email=email_clean,
        tier="standard",
        avatar_url="",
        token=token
    )


@router.post("/logout")
def logout(
    request: Request,
    token: Optional[str] = Query(None),
    authorization: Optional[str] = Header(None)
):
    """Revokes the active session token cleanly."""
    raw_tok = _resolve_token_from_request(token, authorization)
    ip_addr = request.client.host if request.client else ""
    if raw_tok:
        tok_hash = hash_session_token(raw_tok)
        conn = get_db_connection()
        conn.execute("UPDATE user_sessions SET revoked = 1 WHERE token_hash = ?", (tok_hash,))
        conn.commit()
        conn.close()
        record_security_event("logout", "Session revoked on sign out", ip_address=ip_addr)
    return {"success": True, "message": "Signed out cleanly."}


@router.get("/me", response_model=AuthUser)
def get_me(
    token: Optional[str] = Query(None),
    authorization: Optional[str] = Header(None)
):
    """Validates session token against user_sessions and returns active user profile."""
    raw_tok = _resolve_token_from_request(token, authorization)
    conn = get_db_connection()
    billing = conn.execute("SELECT tier FROM billing_accounts WHERE user_id = 'user_default'").fetchone()
    tier = billing["tier"] if billing else "standard"

    if raw_tok and raw_tok not in ("nctok_default", "nctok_demo_token"):
        tok_hash = hash_session_token(raw_tok)
        sess = conn.execute(
            "SELECT * FROM user_sessions WHERE token_hash = ? AND revoked = 0",
            (tok_hash,)
        ).fetchone()
        if not sess:
            conn.close()
            raise HTTPException(status_code=401, detail="Session expired or revoked. Please sign in again.")

        if sess["expires_at"] < datetime.now().isoformat():
            conn.close()
            raise HTTPException(status_code=401, detail="Session has expired. Please sign in again.")

        row = conn.execute("SELECT * FROM users WHERE id = ?", (sess["user_id"],)).fetchone()
        conn.close()
        if not row:
            raise HTTPException(status_code=404, detail="User not found.")

        return AuthUser(
            id=row["id"],
            name=row["name"],
            email=row["email"],
            tier=tier,
            avatar_url=row["avatar_url"],
            token=raw_tok
        )

    # Single-user fallback if no explicit session token header was supplied
    row = conn.execute("SELECT * FROM users ORDER BY created_at ASC LIMIT 1").fetchone()
    conn.close()
    if not row:
        return AuthUser(
            id="usr_default_aarav",
            name="Aarav Sharma",
            email="aarav@neurachat.ai",
            tier=tier,
            avatar_url="",
            token=raw_tok or "nctok_default"
        )

    return AuthUser(
        id=row["id"],
        name=row["name"],
        email=row["email"],
        tier=tier,
        avatar_url=row["avatar_url"],
        token=raw_tok or "nctok_default"
    )


@router.get("/sessions")
def list_sessions(user_id: str = Query("usr_default_aarav")):
    """Lists active and recent sessions for the user (never exposing raw tokens)."""
    conn = get_db_connection()
    rows = conn.execute("""
        SELECT id, user_id, user_agent, ip_address, expires_at, revoked, created_at
        FROM user_sessions
        WHERE user_id = ?
        ORDER BY created_at DESC
        LIMIT 20
    """, (user_id,)).fetchall()
    conn.close()
    return {
        "count": len(rows),
        "sessions": [
            {
                "id": r["id"],
                "user_agent": r["user_agent"],
                "ip_address": r["ip_address"],
                "expires_at": r["expires_at"],
                "revoked": bool(r["revoked"]),
                "created_at": r["created_at"]
            }
            for r in rows
        ]
    }


@router.delete("/sessions/{session_id}")
def revoke_session(session_id: str, request: Request):
    """Revokes a specific session by ID."""
    ip_addr = request.client.host if request.client else ""
    conn = get_db_connection()
    res = conn.execute("UPDATE user_sessions SET revoked = 1 WHERE id = ?", (session_id,))
    conn.commit()
    conn.close()
    if res.rowcount == 0:
        raise HTTPException(status_code=404, detail="Session not found.")
    record_security_event("session_revoked", f"Revoked session {session_id}", ip_address=ip_addr)
    return {"success": True, "session_id": session_id}


@router.post("/change-password")
def change_password(req: ChangePasswordRequest, request: Request):
    """Verifies current password and updates stored hash to fresh salted PBKDF2."""
    ip_addr = request.client.host if request.client else ""
    conn = get_db_connection()
    row = conn.execute("SELECT * FROM users WHERE id = ?", (req.user_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="User account not found.")

    if not verify_password_secure(req.current_password, row["password_hash"]):
        conn.close()
        record_security_event("password_change_failed", "Incorrect current password supplied", user_id=req.user_id, ip_address=ip_addr, severity="warning")
        raise HTTPException(status_code=401, detail="Current password is incorrect.")

    new_hash = hash_password_secure(req.new_password)
    conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (new_hash, req.user_id))
    conn.commit()
    conn.close()

    record_security_event("password_changed", "Password updated with salted PBKDF2", user_id=req.user_id, ip_address=ip_addr)
    return {"success": True, "message": "Password updated securely."}


@router.post("/reset-password")
def reset_password(req: ResetPasswordRequest, request: Request):
    """Local offline password reset by account email."""
    email_clean = req.email.strip().lower()
    ip_addr = request.client.host if request.client else ""
    conn = get_db_connection()
    row = conn.execute("SELECT id FROM users WHERE LOWER(email) = ?", (email_clean,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="No account found for that email.")

    new_hash = hash_password_secure(req.new_password)
    conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (new_hash, row["id"]))
    conn.commit()
    conn.close()

    record_security_event("password_reset", f"Password reset completed for {email_clean}", user_id=row["id"], ip_address=ip_addr)
    return {"success": True, "message": "Password reset successfully."}


@router.patch("/profile")
def update_profile(req: UpdateProfileRequest, request: Request):
    """Updates user display profile."""
    clean_name = req.name.strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Name cannot be empty.")

    conn = get_db_connection()
    res = conn.execute("UPDATE users SET name = ? WHERE id = ?", (clean_name, req.user_id))
    conn.commit()
    row = conn.execute("SELECT id, name, email, tier, avatar_url FROM users WHERE id = ?", (req.user_id,)).fetchone()
    conn.close()

    if res.rowcount == 0 or not row:
        raise HTTPException(status_code=404, detail="User not found.")

    record_security_event("profile_updated", f"Updated display name to '{clean_name}'", user_id=req.user_id)
    return {
        "id": row["id"],
        "name": row["name"],
        "email": row["email"],
        "tier": row["tier"],
        "avatar_url": row["avatar_url"]
    }
