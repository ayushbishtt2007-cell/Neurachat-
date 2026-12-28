import time
import json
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
    with urllib.request.urlopen(r, timeout=60.0) as resp:
        return resp.status, json.loads(resp.read().decode())


print("Waiting for http://127.0.0.1:8080/api/health ...")
health = wait_for_health()
print("Health OK:", health["status"])

st, agents_data = req_json("/api/agents")
print("GET /api/agents:", st, "count =", agents_data["count"])
assert st == 200 and agents_data["count"] == 10

st, plan_data = req_json("/api/agents/plan", method="POST", body={
    "goal": "Research cloud computing and create a presentation"
})
print("POST /api/agents/plan:", st, "steps =", [p["agent_id"] for p in plan_data["plan"]])
assert st == 200 and 2 <= plan_data["steps_count"] <= 4

st, runs_data = req_json("/api/agents/runs")
print("GET /api/agents/runs:", st, "count =", runs_data["count"])
assert st == 200

with urllib.request.urlopen(f"{BASE}/", timeout=5.0) as resp:
    html = resp.read().decode("utf-8", errors="replace")
    assert resp.status == 200 and '<div id="root">' in html
    print("GET / (Frontend Bundle): 200 OK")

print("\n=== ALL LIVE PHASE 7 ENDPOINTS VERIFIED! ===")
