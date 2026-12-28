import time
import json
import urllib.request

BASE = "http://127.0.0.1:8080"

def wait_for_health():
    for i in range(25):
        try:
            with urllib.request.urlopen(f"{BASE}/api/health", timeout=3.0) as resp:
                if resp.status == 200:
                    return json.loads(resp.read().decode())
        except Exception:
            time.sleep(2)
    raise RuntimeError("Server did not become healthy within 50s")

def req_json(path, method="GET", body=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"} if body is not None else {}
    r = urllib.request.Request(f"{BASE}{path}", data=data, headers=headers, method=method)
    with urllib.request.urlopen(r, timeout=10.0) as resp:
        return resp.status, json.loads(resp.read().decode())

print("Waiting for http://127.0.0.1:8080/api/health ...")
health = wait_for_health()
print("Health OK:", health["status"], "| App:", health["app"])

st, srv_data = req_json("/api/mcp/servers")
print("GET /api/mcp/servers:", st, "count =", srv_data["count"])
assert st == 200 and srv_data["count"] >= 1

st, sync_res = req_json("/api/mcp/servers/mcp_neuratools_local/sync", method="POST", body={})
print("POST /api/mcp/servers/mcp_neuratools_local/sync:", st, sync_res["status"], "tools =", sync_res["tool_count"])
assert st == 200 and sync_res["status"] == "connected" and sync_res["tool_count"] >= 3

st, tools_data = req_json("/api/tools")
print("GET /api/tools:", st, "count =", tools_data["count"])
assert st == 200 and tools_data["count"] >= 8

st, exec_res = req_json("/api/tools/execute", method="POST", body={
    "name": "calculator",
    "parameters": {"expression": "(25 * 4) + sqrt(81)"},
    "approved": True
})
print("POST /api/tools/execute (calculator):", st, exec_res["result"]["result"])
assert st == 200 and exec_res["result"]["result"] == 109.0

st, mcp_exec_res = req_json("/api/tools/execute", method="POST", body={
    "name": "mcp_json_formatter",
    "parameters": {"raw_json": '{"platform":"NeuraChat","phase":6}'},
    "approved": True
})
print("POST /api/tools/execute (mcp_json_formatter):", st, mcp_exec_res["status"])
assert st == 200 and mcp_exec_res["status"] == "success"

st, logs_data = req_json("/api/tools/logs?limit=10")
print("GET /api/tools/logs:", st, "count =", logs_data["count"])
assert st == 200 and logs_data["count"] >= 2

# Verify static frontend is served at /
with urllib.request.urlopen(f"{BASE}/", timeout=5.0) as resp:
    html = resp.read().decode("utf-8", errors="replace")
    assert resp.status == 200 and "<div id=\"root\">" in html
    print("GET / (Frontend Bundle): 200 OK")

print("\n=== ALL LIVE HTTP ENDPOINTS VERIFIED SUCCESSFULLY! ===")
