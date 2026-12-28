import json
import time
import urllib.request

BASE = "http://127.0.0.1:8080"


def wait_for_health():
    for _ in range(30):
        try:
            with urllib.request.urlopen(f"{BASE}/api/health", timeout=3.0) as resp:
                if resp.status == 200:
                    return json.loads(resp.read().decode())
        except Exception:
            time.sleep(2)
    raise RuntimeError("Server did not become healthy within 60s")


def req_json(path, method="GET", body=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"} if body is not None else {}
    r = urllib.request.Request(f"{BASE}{path}", data=data, headers=headers, method=method)
    with urllib.request.urlopen(r, timeout=30.0) as resp:
        return resp.status, json.loads(resp.read().decode())


health = wait_for_health()
print("Health OK:", health["status"])

# 1. Generate & download PDF
st, gen = req_json("/api/files/generate", method="POST", body={
    "title": "Live API Test PDF",
    "file_format": "pdf",
    "content": "# Verification\nPDF generated and verified over HTTP."
})
print("POST /api/files/generate (pdf):", st, gen["filename"], gen["file_size_kb"], "KB")
assert st == 200 and gen["file_format"] == "pdf"

with urllib.request.urlopen(f"{BASE}{gen['download_url']}", timeout=10.0) as resp:
    raw = resp.read()
    assert resp.status == 200 and raw.startswith(b"%PDF-1.4")
    print("GET download PDF:", resp.status, len(raw), "bytes")

req_json(f"/api/files/generated/{gen['id']}", method="DELETE")

# 2. Scheduler status & task lifecycle
st, sstat = req_json("/api/scheduler/status")
print("GET /api/scheduler/status:", st, "running =", sstat["scheduler_running"])
assert st == 200 and sstat["scheduler_running"] is True

st, task = req_json("/api/scheduler/tasks", method="POST", body={
    "name": "API Verification Reminder",
    "task_type": "reminder",
    "prompt_or_target": "Check nightly logs",
    "interval_minutes": 60,
    "permission_granted": False
})
assert st == 200
st, run_res = req_json(f"/api/scheduler/tasks/{task['id']}/run", method="POST", body={})
assert st == 200 and run_res["status"] == "success"
print("POST /api/scheduler/tasks/{id}/run:", st, run_res["status"])
req_json(f"/api/scheduler/tasks/{task['id']}", method="DELETE")

with urllib.request.urlopen(f"{BASE}/", timeout=5.0) as resp:
    assert resp.status == 200 and '<div id="root">' in resp.read().decode("utf-8", errors="replace")
    print("GET / (Frontend Bundle): 200 OK")

print("\n=== ALL LIVE PHASE 10 ENDPOINTS VERIFIED! ===")
