from app.database.connection import init_db, get_db_connection
from app.services.security.guard import (
    hash_password_secure,
    verify_password_secure,
    hash_session_token,
    record_security_event,
)
from app.api.settings import get_user_preferences_dict

init_db()


def test_phase11():
    print("--- 1. Testing Salted PBKDF2 Password Hashing ---")
    h1 = hash_password_secure("StrongPass!2026")
    h2 = hash_password_secure("StrongPass!2026")
    print("Hash format prefix:", h1.split("$")[:2])
    assert h1.startswith("pbkdf2_sha256$200000$")
    assert h1 != h2  # unique random salt per hash
    assert verify_password_secure("StrongPass!2026", h1) is True
    assert verify_password_secure("WrongPass", h1) is False
    assert verify_password_secure("password123", "demo_pass_hash") is True

    print("\n--- 2. Testing Session Token Hashing & Security Audit Log ---")
    tok_h = hash_session_token("nctok_sample_secret")
    assert len(tok_h) == 64 and tok_h != "nctok_sample_secret"
    record_security_event("phase11_unit_test", "Verified audit log write", user_id="usr_default_aarav")

    conn = get_db_connection()
    row = conn.execute("SELECT * FROM security_audit_logs WHERE event_type = 'phase11_unit_test'").fetchone()
    assert row is not None
    conn.execute("DELETE FROM security_audit_logs WHERE event_type = 'phase11_unit_test'")
    conn.commit()
    conn.close()

    print("\n--- 3. Testing Default User Personalization Preferences ---")
    prefs = get_user_preferences_dict("usr_default_aarav")
    print("Preferences:", prefs["response_style"], prefs["preferred_language"], "auto_mem =", prefs["auto_extract_memory"])
    assert prefs["response_style"] in ("balanced", "concise", "technical", "friendly", "executive")

    print("\n=== ALL PHASE 11 UNIT TESTS PASSED! ===")


if __name__ == "__main__":
    test_phase11()
