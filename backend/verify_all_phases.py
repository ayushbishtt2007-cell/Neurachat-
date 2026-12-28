"""
NeuraChat AI — Phase 13 Unified End-to-End Verification Suite.
Verifies live HTTP API routes across all 12 architectural phases against http://127.0.0.1:8080.
"""
import base64
import io
import json
import time
import urllib.request
from PIL import Image

BASE = "http://127.0.0.1:8080"


def req(path, method="GET", body=None, headers=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    hdrs = dict(headers or {})
    if body is not None:
        hdrs["Content-Type"] = "application/json"
    r = urllib.request.Request(f"{BASE}{path}", data=data, headers=hdrs, method=method)
    with urllib.request.urlopen(r, timeout=30.0) as resp:
        raw = resp.read()
        ct = resp.headers.get("Content-Type", "")
        parsed = json.loads(raw.decode("utf-8")) if "application/json" in ct else raw
        return resp.status, resp.headers, parsed


def main():
    print("=== NeuraChat AI Phase 13 Full-Platform Verification ===")

    # 1. Health & Security Headers
    st, hdrs, health = req("/api/health")
    assert st == 200 and health["status"] == "healthy"
    assert hdrs.get("X-Content-Type-Options") == "nosniff"
    print("[PASS] 1. Health & Security Headers")

    # 2. Multi-Model Registry & Modes
    st, _, models = req("/api/models")
    assert st == 200 and len(models) >= 3
    st, _, modes = req("/api/models/modes")
    assert st == 200 and len(modes) >= 5
    print(f"[PASS] 2. Multi-Model Engine ({len(models)} models, {len(modes)} modes)")

    # 3. Projects & Persistent Memory
    st, _, projs = req("/api/projects")
    assert st == 200 and len(projs) >= 1
    st, _, mem = req("/api/memory", method="POST", body={
        "category": "important_fact",
        "topic": "Phase 13 Check",
        "content": "Verified end-to-end persistence",
        "importance_score": 0.9
    })
    assert st == 200 and mem["id"]
    req(f"/api/memory/{mem['id']}", method="DELETE")
    print("[PASS] 3. Projects & Persistent Memory")

    # 4. Document Library & RAG Search
    st, _, docs = req("/api/documents")
    assert st == 200
    print(f"[PASS] 4. Document RAG Engine ({len(docs)} indexed docs)")

    # 5. Web Search & Research Reports
    st, _, srch = req("/api/search?q=FastAPI+framework&count=2")
    assert st == 200 and len(srch) >= 1
    st, _, reps = req("/api/search/reports")
    assert st == 200
    print(f"[PASS] 5. Web Search & Deep Research ({len(srch)} results, {len(reps)} reports)")

    # 6. NeuraTools & MCP Client
    st, _, sync_res = req("/api/mcp/servers/mcp_neuratools_local/sync", method="POST", body={})
    assert st == 200 and sync_res["status"] == "connected"
    st, _, tools = req("/api/tools")
    assert st == 200 and tools["count"] >= 8
    st, _, calc = req("/api/tools/execute", method="POST", body={
        "name": "calculator",
        "parameters": {"expression": "12^2 + sqrt(16)"},
        "approved": True
    })
    assert st == 200 and calc["result"]["result"] == 148.0
    print(f"[PASS] 6. NeuraTools & MCP ({tools['count']} tools, MCP connected)")

    # 7. AI Agent Orchestrator
    st, _, agents = req("/api/agents")
    assert st == 200 and agents["count"] == 10
    st, _, plan = req("/api/agents/plan", method="POST", body={"goal": "Research AI safety and write summary"})
    assert st == 200 and 2 <= plan["steps_count"] <= 4
    print(f"[PASS] 7. AI Agent Orchestrator ({agents['count']} specialized agents)")

    # 8. Multimodal Vision, Image Studio & Voice
    img = Image.new("RGB", (64, 64), color=(80, 140, 240))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    img_url = "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("utf-8")
    st, _, vis = req("/api/multimodal/vision/analyze", method="POST", body={
        "image_data_url": img_url,
        "prompt": "Inspect",
        "task_type": "describe",
        "model_id": "Qwen/Qwen2.5-0.5B-Instruct"
    })
    assert st == 200 and vis["metadata"]["dimensions"] == "64x64"
    st, _, vcfg = req("/api/multimodal/voice/config")
    assert st == 200 and any(l["code"] == "hi-IN" for l in vcfg["supported_languages"])
    print("[PASS] 8. Multimodal Vision, Image Studio & Voice")

    # 9. Code Interpreter & Data Analysis
    st, _, env = req("/api/code/environment")
    assert st == 200 and env["network_disabled"] is True
    st, _, run = req("/api/code/execute", method="POST", body={"code": "print(sum([10, 20, 30]))"})
    assert st == 200 and "60" in run["stdout"]
    st, _, ds = req("/api/analytics/datasets")
    assert st == 200
    print("[PASS] 9. Isolated Code Interpreter & Data Analysis")

    # 10. Real Document Generator & Scheduler
    st, _, gfile = req("/api/files/generate", method="POST", body={
        "title": "Phase 13 Audit PDF",
        "file_format": "pdf",
        "content": "# Audit\nVerified in Phase 13."
    })
    assert st == 200
    st, _, dl = req(gfile["download_url"])
    assert st == 200 and dl.startswith(b"%PDF-1.4")
    req(f"/api/files/generated/{gfile['id']}", method="DELETE")
    st, _, sstat = req("/api/scheduler/status")
    assert st == 200 and sstat["scheduler_running"] is True
    print("[PASS] 10. Document Generator & Task Scheduler")

    # 11. Auth, Personalization & Security Audit
    st, _, prefs = req("/api/settings/preferences")
    assert st == 200
    st, _, logs = req("/api/settings/security-logs?limit=5")
    assert st == 200
    print("[PASS] 11. Authentication, Personalization & Audit Logs")

    # 12. Bento-Grid Frontend Bundle
    st, _, html = req("/")
    assert st == 200 and b'<div id="root">' in html
    print("[PASS] 12. Bento-Grid Frontend Bundle Served at /")

    print("\n=== ALL 12 SUBSYSTEM VERIFICATIONS PASSED! ===")


if __name__ == "__main__":
    main()
