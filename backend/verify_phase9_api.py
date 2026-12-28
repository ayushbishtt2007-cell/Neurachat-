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

st, env = req_json("/api/code/environment")
print("GET /api/code/environment:", st, "Python", env["python_version"])
assert st == 200 and env["network_disabled"] is True

st, exec_res = req_json("/api/code/execute", method="POST", body={
    "code": "import pandas as pd\ndf = pd.DataFrame({'x': [1, 2, 3], 'y': [10, 20, 30]})\nprint('sum_y=', int(df['y'].sum()))"
})
print("POST /api/code/execute:", st, exec_res["status"], exec_res["stdout"].strip())
assert st == 200 and exec_res["status"] == "success" and "sum_y= 60" in exec_res["stdout"]

st, ds_list = req_json("/api/analytics/datasets")
print("GET /api/analytics/datasets:", st, "count =", ds_list["count"])
assert st == 200

with urllib.request.urlopen(f"{BASE}/", timeout=5.0) as resp:
    assert resp.status == 200 and '<div id="root">' in resp.read().decode("utf-8", errors="replace")
    print("GET / (Frontend Bundle): 200 OK")

print("\n=== ALL LIVE PHASE 9 ENDPOINTS VERIFIED! ===")
