"""NeuraChat AI - API Integration Verification Script."""
import sys
from pathlib import Path

# Add backend to path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from fastapi.testclient import TestClient
from app.main import app

def run_tests():
    print("\n--- Starting NeuraChat AI Backend Verification ---")
    client = TestClient(app)

    # 1. Health check
    res = client.get("/api/health")
    print(f"1. Health Check [GET /api/health]: {res.status_code}")
    assert res.status_code == 200
    data = res.json()
    print(f"   App Name: {data['app']}, Status: {data['status']}, Device: {data['hardware']['device']}")

    # 2. Models list
    res = client.get("/api/models")
    print(f"2. Models List [GET /api/models]: {res.status_code}")
    assert res.status_code == 200
    models = res.json()
    print(f"   Available models count: {len(models)}")
    for m in models:
        print(f"   - {m['short_name']} ({m['model_type']}) | Downloaded: {m['is_downloaded']}")

    # 3. Datasets list
    res = client.get("/api/datasets")
    print(f"3. Datasets List [GET /api/datasets]: {res.status_code}")
    assert res.status_code == 200
    datasets = res.json()
    print(f"   Datasets count: {len(datasets)}")
    for d in datasets:
        print(f"   - {d['name']} ({d['total_examples']} records, format: {d['format']})")

    # 4. Conversations CRUD
    res = client.post("/api/conversations", json={"title": "Verification Conversation"})
    print(f"4. Create Conversation [POST /api/conversations]: {res.status_code}")
    assert res.status_code == 200
    conv = res.json()
    conv_id = conv["id"]
    print(f"   Created Conversation ID: {conv_id}")

    res = client.get(f"/api/conversations/{conv_id}")
    assert res.status_code == 200
    print(f"   Retrieved Conversation: {res.json()['title']}")

    # 5. Non-streaming Chat
    res = client.post("/api/chat", json={
        "conversation_id": conv_id,
        "message": "Hello NeuraChat AI, can you confirm the system is active?",
        "model_name": "Qwen/Qwen2.5-0.5B-Instruct"
    })
    print(f"5. Chat Request [POST /api/chat]: {res.status_code}")
    assert res.status_code == 200
    chat_resp = res.json()
    print(f"   Model Used: {chat_resp['model_used']}")
    print(f"   Response Preview: {chat_resp['response'][:100]}...")

    # 6. Training Status
    res = client.get("/api/training/status")
    print(f"6. Training Status [GET /api/training/status]: {res.status_code}")
    assert res.status_code == 200
    status = res.json()
    print(f"   Training Status: {status['status']}, Device: {status['device']}")

    # 7. Delete test conversation
    res = client.delete(f"/api/conversations/{conv_id}")
    print(f"7. Delete Conversation [DELETE /api/conversations/{conv_id}]: {res.status_code}")
    assert res.status_code == 200

    print("\n[SUCCESS] All core backend verification tests passed flawlessly!\n")

if __name__ == "__main__":
    run_tests()

