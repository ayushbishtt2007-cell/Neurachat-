import json
import time
import urllib.error
import urllib.request
from app.database.connection import get_db_connection

BASE = "http://127.0.0.1:8080"


def wait_for_health():
    for _ in range(30):
        try:
            with urllib.request.urlopen(f"{BASE}/api/health", timeout=3.0) as resp:
                if resp.status == 200:
                    return resp.headers, json.loads(resp.read().decode())
        except Exception:
            time.sleep(2)
    raise RuntimeError("Server did not become healthy within 60s")


def req_json(path, method="GET", body=None, headers=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    hdrs = dict(headers or {})
    if body is not None:
        hdrs["Content-Type"] = "application/json"
    r = urllib.request.Request(f"{BASE}{path}", data=data, headers=hdrs, method=method)
    with urllib.request.urlopen(r, timeout=20.0) as resp:
        return resp.status, resp.headers, json.loads(resp.read().decode())


hdrs, health = wait_for_health()
print("Health OK:", health["status"])
print("Security Header X-Content-Type-Options:", hdrs.get("X-Content-Type-Options"))
assert hdrs.get("X-Content-Type-Options") == "nosniff"
assert hdrs.get("X-Frame-Options") == "SAMEORIGIN"

test_email = f"sec_test_{int(time.time())}@neurachat.ai"

# 1. Register new test user
st, _, reg = req_json("/api/auth/register", method="POST", body={
    "name": "Security Tester",
    "email": test_email,
    "password": "InitPassword123"
})
assert st == 200 and reg["email"] == test_email and reg["token"].startswith("nctok_")
print("POST /api/auth/register:", st, reg["id"])

# 2. Validate /me with Bearer token
st, _, me = req_json("/api/auth/me", headers={"Authorization": f"Bearer {reg['token']}"})
assert st == 200 and me["id"] == reg["id"]
print("GET /api/auth/me (Bearer token):", st, me["email"])

# 3. Change password & reject wrong current password
try:
    req_json("/api/auth/change-password", method="POST", body={
        "user_id": reg["id"],
        "current_password": "WrongPassword",
        "new_password": "NewPassword456"
    })
    raise AssertionError("Expected 401 on wrong current password")
except urllib.error.HTTPError as he:
    assert he.code == 401
    print("POST /api/auth/change-password (wrong pass rejected):", he.code)

st, _, cp = req_json("/api/auth/change-password", method="POST", body={
    "user_id": reg["id"],
    "current_password": "InitPassword123",
    "new_password": "NewPassword456"
})
assert st == 200 and cp["success"] is True

# 4. Logout & confirm revoked token returns 401
req_json("/api/auth/logout", method="POST", headers={"Authorization": f"Bearer {reg['token']}"})
try:
    req_json("/api/auth/me", headers={"Authorization": f"Bearer {reg['token']}"})
    raise AssertionError("Expected 401 for revoked token")
except urllib.error.HTTPError as he:
    assert he.code == 401
    print("POST /api/auth/logout -> revoked token rejected with:", he.code)

# 5. Preferences & Security Audit Log
st, _, prefs = req_json("/api/settings/preferences", method="POST", body={
    "user_id": reg["id"],
    "response_style": "technical",
    "response_length": "concise" if False else "short",
    "preferred_language": "English",
    "auto_extract_memory": True
})
assert st == 200 and prefs["response_style"] == "technical"
print("POST /api/settings/preferences:", st, prefs["response_style"])

st, _, logs = req_json("/api/settings/security-logs?limit=10")
assert st == 200 and logs["count"] >= 1
print("GET /api/settings/security-logs:", st, "count =", logs["count"])

# Cleanup temporary test user
conn = get_db_connection()
conn.execute("DELETE FROM user_preferences WHERE user_id = ?", (reg["id"],))
conn.execute("DELETE FROM users WHERE id = ?", (reg["id"],))
conn.commit()
conn.close()

with urllib.request.urlopen(f"{BASE}/", timeout=5.0) as resp:
    assert resp.status == 200 and '<div id="root">' in resp.read().decode("utf-8", errors="replace")
    print("GET / (Frontend Bundle): 200 OK")

print("\n=== ALL LIVE PHASE 11 ENDPOINTS VERIFIED! ===")
