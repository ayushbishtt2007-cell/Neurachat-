import logging
from typing import Optional
from fastapi import APIRouter, Query, Request
from pydantic import BaseModel

from app.database.connection import get_db_connection
from app.services.security.guard import record_security_event

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/settings", tags=["Personalization & Security Settings"])


class PreferencesUpdateRequest(BaseModel):
    user_id: str = "usr_default_aarav"
    response_style: Optional[str] = None  # balanced | concise | technical | friendly | executive
    response_length: Optional[str] = None  # short | medium | detailed
    preferred_language: Optional[str] = None
    default_model: Optional[str] = None
    default_mode: Optional[str] = None
    auto_extract_memory: Optional[bool] = None
    memory_retention_days: Optional[int] = None
    theme: Optional[str] = None


def get_user_preferences_dict(user_id: str = "usr_default_aarav") -> dict:
    conn = get_db_connection()
    row = conn.execute("SELECT * FROM user_preferences WHERE user_id = ?", (user_id,)).fetchone()
    conn.close()

    if not row:
        return {
            "user_id": user_id,
            "response_style": "balanced",
            "response_length": "medium",
            "preferred_language": "English",
            "default_model": "Qwen/Qwen2.5-0.5B-Instruct",
            "default_mode": "balanced",
            "auto_extract_memory": True,
            "memory_retention_days": 0,
            "theme": "dark"
        }

    return {
        "user_id": row["user_id"],
        "response_style": row["response_style"],
        "response_length": row["response_length"],
        "preferred_language": row["preferred_language"],
        "default_model": row["default_model"],
        "default_mode": row["default_mode"],
        "auto_extract_memory": bool(row["auto_extract_memory"]),
        "memory_retention_days": row["memory_retention_days"],
        "theme": row["theme"],
        "updated_at": row["updated_at"]
    }


@router.get("/preferences")
def get_preferences(user_id: str = Query("usr_default_aarav")):
    """Returns persisted personalization and privacy preferences."""
    return get_user_preferences_dict(user_id)


@router.post("/preferences")
def update_preferences(req: PreferencesUpdateRequest, request: Request):
    """Updates personalization preferences."""
    cur = get_user_preferences_dict(req.user_id)
    style = req.response_style if req.response_style in ("balanced", "concise", "technical", "friendly", "executive") else cur["response_style"]
    length = req.response_length if req.response_length in ("short", "medium", "detailed") else cur["response_length"]
    lang = req.preferred_language.strip() if req.preferred_language else cur["preferred_language"]
    def_model = req.default_model.strip() if req.default_model else cur["default_model"]
    def_mode = req.default_mode.strip() if req.default_mode else cur["default_mode"]
    auto_mem = 1 if (req.auto_extract_memory if req.auto_extract_memory is not None else cur["auto_extract_memory"]) else 0
    ret_days = max(0, min(3650, int(req.memory_retention_days))) if req.memory_retention_days is not None else cur["memory_retention_days"]
    theme = req.theme if req.theme in ("dark", "light") else cur["theme"]

    conn = get_db_connection()
    conn.execute("""
        INSERT INTO user_preferences (
            user_id, response_style, response_length, preferred_language,
            default_model, default_mode, auto_extract_memory, memory_retention_days, theme, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(user_id) DO UPDATE SET
            response_style = excluded.response_style,
            response_length = excluded.response_length,
            preferred_language = excluded.preferred_language,
            default_model = excluded.default_model,
            default_mode = excluded.default_mode,
            auto_extract_memory = excluded.auto_extract_memory,
            memory_retention_days = excluded.memory_retention_days,
            theme = excluded.theme,
            updated_at = excluded.updated_at
    """, (req.user_id, style, length, lang, def_model, def_mode, auto_mem, ret_days, theme))
    conn.commit()
    conn.close()

    ip_addr = request.client.host if request.client else ""
    record_security_event("preferences_updated", f"Updated personalization (style={style}, lang={lang}, auto_memory={bool(auto_mem)})", user_id=req.user_id, ip_address=ip_addr)
    return get_user_preferences_dict(req.user_id)


@router.get("/security-logs")
def get_security_audit_logs(limit: int = Query(50, ge=1, le=200)):
    """Returns recent security audit events (passwords and keys never logged)."""
    conn = get_db_connection()
    rows = conn.execute("""
        SELECT * FROM security_audit_logs
        ORDER BY created_at DESC
        LIMIT ?
    """, (limit,)).fetchall()
    conn.close()

    return {
        "count": len(rows),
        "logs": [
            {
                "id": r["id"],
                "user_id": r["user_id"],
                "event_type": r["event_type"],
                "detail": r["detail"],
                "ip_address": r["ip_address"],
                "severity": r["severity"],
                "created_at": r["created_at"]
            }
            for r in rows
        ]
    }
