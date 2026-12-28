"""Verification script for signed UPI QR delivery, integrity checks, anti-replay, and plan activation."""
import hashlib
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

BASE = "http://127.0.0.1:8080"
EXPECTED_QR_SHA256 = "fb2757a3a1b5be831301ce84507e0de74afc9503197a90064234c7fc954d62dd"

sys.path.insert(0, str(Path(__file__).resolve().parent))
from app.database.connection import get_db_connection  # noqa: E402


def http_req(method: str, path: str, body=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"} if body is not None else {}
    req = urllib.request.Request(f"{BASE}{path}", data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return resp.status, {k.lower(): v for k, v in resp.headers.items()}, resp.read()
    except urllib.error.HTTPError as e:
        return e.code, {k.lower(): v for k, v in e.headers.items()}, e.read()


def main():
    conn = get_db_connection()
    orig_billing = dict(conn.execute("SELECT * FROM billing_accounts WHERE user_id = 'user_default'").fetchone())
    orig_user = dict(conn.execute("SELECT id, tier FROM users WHERE id = 'usr_default_aarav'").fetchone())
    conn.close()

    created_orders = []
    test_utr = "998877665544"

    try:
        # 1. QR Security Status
        code, _, raw = http_req("GET", "/api/payments/qr-security-status")
        assert code == 200, f"Status endpoint failed: {code} {raw}"
        sec = json.loads(raw)
        assert sec["verified"] is True
        assert sec["payee_name"] == "Ayush Bisht"
        assert sec["sha256_prefix"] == EXPECTED_QR_SHA256[:12]
        print("[PASS] 1. QR security status & SHA-256 checksum verified")

        # 2. Create Signed INR Pro Order
        code, _, raw = http_req("POST", "/api/payments/create-order", {"item_type": "subscription", "item_id": "pro"})
        assert code == 200, f"Create order failed: {code} {raw}"
        order1 = json.loads(raw)
        created_orders.append(order1["order_id"])
        assert order1["currency"] == "INR" and order1["total_usd"] == 1699.0
        assert order1["payee_vpa"] == "6398958791@fam"
        print("[PASS] 2. Signed INR Pro checkout order created (INR 1699.00)")

        # 3. Fetch QR Image via Signed URL & Check Headers + SHA-256
        code, hdrs, qr_bytes = http_req("GET", order1["qr_image_url"])
        assert code == 200, f"QR fetch failed: {code}"
        assert hashlib.sha256(qr_bytes).hexdigest() == EXPECTED_QR_SHA256
        assert "no-store" in hdrs.get("cache-control", "")
        assert hdrs.get("x-content-type-options") == "nosniff"
        print("[PASS] 3. QR image streamed with exact SHA-256 & no-store security headers")

        # 4. Reject Tampered QR Token
        code, _, _ = http_req("GET", f"/api/payments/upi-qr/{order1['order_id']}?token=invalid_tampered_token_1234")
        assert code == 403, f"Expected 403 for bad token, got {code}"
        print("[PASS] 4. Invalid QR token rejected with 403")

        # 5. Reject Malformed UTR, Bad Signature, and Amount Mismatch
        for label, payload, expected in [
            ("short UTR", {"order_id": order1["order_id"], "item_id": "pro", "payment_method": "upi", "utr_number": "12345", "qr_signature": order1["qr_signature"]}, 400),
            ("tampered signature", {"order_id": order1["order_id"], "item_id": "pro", "payment_method": "upi", "utr_number": test_utr, "qr_signature": "bad_sig"}, 403),
            ("amount mismatch", {"order_id": order1["order_id"], "item_id": "pro", "payment_method": "upi", "utr_number": test_utr, "qr_signature": order1["qr_signature"], "confirmed_amount_inr": 1.0}, 400),
        ]:
            code, _, _ = http_req("POST", "/api/payments/confirm", payload)
            assert code == expected, f"Expected {expected} for {label}, got {code}"
        print("[PASS] 5. Malformed UTR (400), tampered signature (403), and amount mismatch (400) blocked")

        # 6. Confirm With Valid Unique 12-Digit UTR -> Activates Pro Plan
        code, _, raw = http_req("POST", "/api/payments/confirm", {
            "order_id": order1["order_id"],
            "item_id": "pro",
            "payment_method": "upi",
            "utr_number": test_utr,
            "qr_signature": order1["qr_signature"],
            "confirmed_amount_inr": 1699.0,
        })
        assert code == 200, f"Confirm failed: {code} {raw}"
        txn = json.loads(raw)
        assert txn["utr_number"] == test_utr and txn["currency"] == "INR"
        _, _, acc_raw = http_req("GET", "/api/payments/account")
        assert json.loads(acc_raw)["tier"] == "pro"
        print("[PASS] 6. Valid 12-digit UTR activated Pro tier cleanly")

        # 7. Anti-Replay: Same Order & Completed QR Blocked
        code, _, _ = http_req("POST", "/api/payments/confirm", {"order_id": order1["order_id"], "item_id": "pro", "payment_method": "upi", "utr_number": "112233445566", "qr_signature": order1["qr_signature"]})
        assert code == 409, f"Expected 409 on order replay, got {code}"
        code, _, _ = http_req("GET", order1["qr_image_url"])
        assert code == 409, f"Expected 409 on completed order QR, got {code}"

        # 8. Anti-Replay: Reusing Same UTR on New Order Blocked (409)
        code, _, raw2 = http_req("POST", "/api/payments/create-order", {"item_type": "credits_pack", "item_id": "pack_5"})
        assert code == 200
        order2 = json.loads(raw2)
        created_orders.append(order2["order_id"])
        code, _, _ = http_req("POST", "/api/payments/confirm", {"order_id": order2["order_id"], "item_id": "pack_5", "payment_method": "upi", "utr_number": test_utr, "qr_signature": order2["qr_signature"], "confirmed_amount_inr": 399.0})
        assert code == 409, f"Expected 409 on duplicate UTR replay, got {code}"
        print("[PASS] 7. Order replay & duplicate UTR reuse blocked (409)")

        # 9. Compiled JS Bundle Check
        code, _, html = http_req("GET", "/")
        assert code == 200 and b'/assets/index-' in html
        print("[PASS] 8. Live UI serves compiled production bundle at /")
        print("\n=== ALL QR SECURITY & ACTIVATION CHECKS PASSED ===")
    finally:
        conn = get_db_connection()
        for oid in created_orders:
            conn.execute("DELETE FROM payment_transactions WHERE order_id = ?", (oid,))
            conn.execute("DELETE FROM payment_orders WHERE order_id = ?", (oid,))
        conn.execute(
            "UPDATE billing_accounts SET tier = ?, credit_balance_usd = ?, tokens_remaining = ?, updated_at = ? WHERE user_id = 'user_default'",
            (orig_billing["tier"], orig_billing["credit_balance_usd"], orig_billing["tokens_remaining"], orig_billing["updated_at"]),
        )
        conn.execute("UPDATE users SET tier = ? WHERE id = ?", (orig_user["tier"], orig_user["id"]))
        conn.commit()
        conn.close()


if __name__ == "__main__":
    main()
