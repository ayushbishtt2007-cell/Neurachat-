import base64
import io
import json
import time
import urllib.request
from PIL import Image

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

# 1. Vision analyze endpoint
img = Image.new("RGB", (80, 60), color=(30, 180, 90))
buf = io.BytesIO()
img.save(buf, format="PNG")
img_b64 = "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("utf-8")

st, vis = req_json("/api/multimodal/vision/analyze", method="POST", body={
    "image_data_url": img_b64,
    "prompt": "What color is this image?",
    "task_type": "describe",
    "model_id": "Qwen/Qwen2.5-0.5B-Instruct"
})
print("POST /api/multimodal/vision/analyze:", st, vis["status"], vis["metadata"]["dimensions"])
assert st == 200 and vis["metadata"]["dimensions"] == "80x60"

# 2. Image providers & gallery
st, prov = req_json("/api/multimodal/images/providers")
print("GET /api/multimodal/images/providers:", st, len(prov["providers"]))
assert st == 200 and len(prov["providers"]) == 3

st, gal = req_json("/api/multimodal/images")
print("GET /api/multimodal/images:", st, "count =", gal["count"])
assert st == 200

# 3. Voice config GET & POST
st, vcfg = req_json("/api/multimodal/voice/config")
print("GET /api/multimodal/voice/config:", st, vcfg["language"])
assert st == 200 and len(vcfg["supported_languages"]) >= 6

st, vupd = req_json("/api/multimodal/voice/config", method="POST", body={
    "user_id": "usr_default_aarav",
    "language": "en-US",
    "speech_rate": 1.0
})
print("POST /api/multimodal/voice/config:", st, vupd["language"])
assert st == 200

with urllib.request.urlopen(f"{BASE}/", timeout=5.0) as resp:
    assert resp.status == 200 and '<div id="root">' in resp.read().decode("utf-8", errors="replace")
    print("GET / (Frontend Bundle): 200 OK")

print("\n=== ALL LIVE PHASE 8 ENDPOINTS VERIFIED! ===")
