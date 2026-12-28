import hashlib
import hmac
import logging
import os
import re
import secrets
import uuid
from datetime import datetime, timedelta
from typing import List, Optional

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import Response
from pydantic import BaseModel

from app.config import DATA_DIR
from app.database.connection import get_db_connection
from app.services.security.guard import record_security_event

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/payments", tags=["Payments & Billing"])

# Pinned Merchant UPI QR Configuration (tamper-verified on every read)
MERCHANT_PAYEE_NAME = "Ayush Bisht"
MERCHANT_PAYEE_VPA = "6398958791@fam"
MERCHANT_QR_PATH = DATA_DIR / "payments" / "merchant_upi_qr.jpg"
MERCHANT_QR_SHA256 = "fb2757a3a1b5be831301ce84507e0de74afc9503197a90064234c7fc954d62dd"
ORDER_TTL_MINUTES = 15

_UTR_PATTERN = re.compile(r"^\d{12}$")


def _get_payment_hmac_secret() -> bytes:
    """Returns server-side HMAC key for signing QR orders; never exposed to clients."""
    env_secret = os.getenv("NEURACHAT_PAYMENT_HMAC_SECRET", "").strip()
    if env_secret:
        return env_secret.encode("utf-8")

    secret_file = DATA_DIR / "payments" / ".hmac_secret"
    secret_file.parent.mkdir(parents=True, exist_ok=True)
    if secret_file.exists():
        stored = secret_file.read_text(encoding="utf-8").strip()
        if len(stored) >= 32:
            return stored.encode("utf-8")

    generated = secrets.token_hex(32)
    secret_file.write_text(generated, encoding="utf-8")
    return generated.encode("utf-8")


def _sign_order_payload(
    order_id: str,
    item_id: str,
    amount_inr: float,
    payee_vpa: str,
    expires_at: str,
) -> str:
    """Computes HMAC-SHA256 binding checkout order details to the pinned QR hash."""
    canonical = f"{order_id}|{item_id}|{amount_inr:.2f}|{payee_vpa}|{expires_at}|{MERCHANT_QR_SHA256}"
    return hmac.new(
        _get_payment_hmac_secret(),
        canonical.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def _verify_qr_asset_integrity(ip_address: str = "") -> bytes:
    """Verifies merchant UPI QR file exists and matches its pinned SHA-256 checksum."""
    if not MERCHANT_QR_PATH.exists():
        record_security_event(
            "qr_asset_missing",
            f"Merchant QR file missing at {MERCHANT_QR_PATH}",
            ip_address=ip_address,
            severity="critical",
        )
        raise HTTPException(
            status_code=500,
            detail="Merchant QR security check failed: payment QR asset is unavailable.",
        )

    raw_bytes = MERCHANT_QR_PATH.read_bytes()
    actual_sha256 = hashlib.sha256(raw_bytes).hexdigest()
    if not hmac.compare_digest(actual_sha256, MERCHANT_QR_SHA256):
        record_security_event(
            "qr_integrity_tamper_detected",
            f"SHA-256 mismatch for merchant QR! Expected {MERCHANT_QR_SHA256[:12]}, got {actual_sha256[:12]}",
            ip_address=ip_address,
            severity="critical",
        )
        raise HTTPException(
            status_code=500,
            detail="Security alert: Merchant QR integrity check failed. Payment blocked.",
        )
    return raw_bytes


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _mask_vpa(vpa: str) -> str:
    local, _, domain = vpa.partition("@")
    if len(local) <= 4:
        return f"***@{domain}"
    return f"{local[:2]}******{local[-2:]}@{domain}"


# Pricing Table Catalog (INR)
PLANS = {
    "pro": {
        "name": "NeuraChat Pro Monthly Subscription",
        "type": "subscription",
        "price_inr": 1699.00,
        "tier": "pro",
        "tokens_granted": 15000000,
    },
    "enterprise": {
        "name": "NeuraChat Enterprise Annual Access",
        "type": "subscription",
        "price_inr": 19999.00,
        "tier": "enterprise",
        "tokens_granted": 200000000,
    },
    "pack_5": {
        "name": "Model Compute Credits (2.5M Tokens)",
        "type": "credits_pack",
        "price_inr": 399.00,
        "tokens_granted": 2500000,
    },
    "pack_15": {
        "name": "Model Compute Credits (10M Tokens)",
        "type": "credits_pack",
        "price_inr": 1249.00,
        "tokens_granted": 10000000,
    },
    "pack_50": {
        "name": "Model Compute Credits (50M Tokens)",
        "type": "credits_pack",
        "price_inr": 4199.00,
        "tokens_granted": 50000000,
    },
}


class BillingAccountResponse(BaseModel):
    user_id: str
    tier: str
    credit_balance_usd: float
    tokens_used_total: int
    tokens_remaining: int
    active_since: str
    updated_at: str


class CreateOrderRequest(BaseModel):
    item_type: str  # 'subscription' or 'credits_pack'
    item_id: str    # 'pro', 'enterprise', 'pack_5', etc.
    currency: Optional[str] = "INR"


class CreateOrderResponse(BaseModel):
    order_id: str
    item_id: str
    item_name: str
    item_type: str
    amount_usd: float
    currency: str
    tax_usd: float
    total_usd: float
    client_secret: str
    qr_image_url: str
    payee_name: str
    payee_vpa: str
    qr_signature: str
    qr_sha256_prefix: str
    expires_at: str


class ConfirmPaymentRequest(BaseModel):
    order_id: str
    item_id: str
    payment_method: str  # 'upi', 'card', 'wallet'
    customer_name: Optional[str] = "Aarav"
    customer_email: Optional[str] = "aarav@neurachat.ai"
    card_last4: Optional[str] = "4242"
    upi_vpa: Optional[str] = None
    utr_number: Optional[str] = None
    qr_signature: Optional[str] = None
    confirmed_amount_inr: Optional[float] = None


class TransactionResponse(BaseModel):
    id: str
    order_id: str
    amount_usd: float
    currency: str
    item_name: str
    item_type: str
    payment_method: str
    payment_provider: str
    status: str
    customer_name: str
    customer_email: str
    card_last4: str
    utr_number: Optional[str] = None
    receipt_number: str
    created_at: str


@router.get("/qr-security-status")
def get_qr_security_status(request: Request):
    """Reports live SHA-256 verification status of the merchant UPI QR asset."""
    ip_addr = request.client.host if request.client else ""
    try:
        _verify_qr_asset_integrity(ip_addr)
        verified = True
    except HTTPException:
        verified = False

    return {
        "verified": verified,
        "payee_name": MERCHANT_PAYEE_NAME,
        "payee_vpa_masked": _mask_vpa(MERCHANT_PAYEE_VPA),
        "sha256_prefix": MERCHANT_QR_SHA256[:12],
        "order_ttl_minutes": ORDER_TTL_MINUTES,
        "signature_alg": "HMAC-SHA256",
        "utr_replay_protection": True,
    }


@router.get("/account", response_model=BillingAccountResponse)
def get_billing_account():
    """Returns the current user billing account and model token balances."""
    conn = get_db_connection()
    row = conn.execute("SELECT * FROM billing_accounts WHERE user_id = 'user_default'").fetchone()
    conn.close()

    if not row:
        now = datetime.now().isoformat()
        return BillingAccountResponse(
            user_id="user_default",
            tier="standard",
            credit_balance_usd=399.00,
            tokens_used_total=0,
            tokens_remaining=2500000,
            active_since=now,
            updated_at=now,
        )

    return BillingAccountResponse(
        user_id=row["user_id"],
        tier=row["tier"],
        credit_balance_usd=float(row["credit_balance_usd"]),
        tokens_used_total=int(row["tokens_used_total"]),
        tokens_remaining=int(row["tokens_remaining"]),
        active_since=row["active_since"],
        updated_at=row["updated_at"],
    )


@router.post("/create-order", response_model=CreateOrderResponse)
def create_order(req: CreateOrderRequest, request: Request):
    """Generates a persisted, HMAC-signed checkout order bound to the verified merchant UPI QR."""
    if req.item_id not in PLANS:
        raise HTTPException(status_code=400, detail=f"Invalid plan or credit pack '{req.item_id}'.")

    ip_addr = request.client.host if request.client else ""
    _verify_qr_asset_integrity(ip_addr)

    plan = PLANS[req.item_id]
    order_id = f"ord_{uuid.uuid4().hex[:12]}"
    client_secret = f"sec_live_{uuid.uuid4().hex[:16]}"
    qr_access_token = secrets.token_urlsafe(24)

    now_dt = datetime.now()
    expires_dt = now_dt + timedelta(minutes=ORDER_TTL_MINUTES)
    now_iso = now_dt.isoformat()
    expires_iso = expires_dt.isoformat()

    subtotal = float(plan["price_inr"])
    tax = 0.00
    total = round(subtotal + tax, 2)

    qr_sig = _sign_order_payload(order_id, req.item_id, total, MERCHANT_PAYEE_VPA, expires_iso)

    conn = get_db_connection()
    try:
        conn.execute(
            """
            INSERT INTO payment_orders (
                order_id, user_id, item_id, item_type, item_name, amount_inr,
                currency, payee_vpa, qr_token_hash, qr_signature, status,
                expires_at, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                order_id,
                "user_default",
                req.item_id,
                plan["type"],
                plan["name"],
                total,
                "INR",
                MERCHANT_PAYEE_VPA,
                _hash_token(qr_access_token),
                qr_sig,
                "pending",
                expires_iso,
                now_iso,
            ),
        )
        conn.commit()
    finally:
        conn.close()

    record_security_event(
        "payment_order_created",
        f"Signed order {order_id} created for {req.item_id} (INR {total:.2f})",
        user_id="user_default",
        ip_address=ip_addr,
    )
    logger.info("Created signed checkout order %s for item %s (INR %s)", order_id, plan["name"], total)

    return CreateOrderResponse(
        order_id=order_id,
        item_id=req.item_id,
        item_name=plan["name"],
        item_type=plan["type"],
        amount_usd=subtotal,
        currency="INR",
        tax_usd=tax,
        total_usd=total,
        client_secret=client_secret,
        qr_image_url=f"/api/payments/upi-qr/{order_id}?token={qr_access_token}",
        payee_name=MERCHANT_PAYEE_NAME,
        payee_vpa=MERCHANT_PAYEE_VPA,
        qr_signature=qr_sig,
        qr_sha256_prefix=MERCHANT_QR_SHA256[:12],
        expires_at=expires_iso,
    )


@router.get("/upi-qr/{order_id}")
def get_signed_upi_qr(
    order_id: str,
    request: Request,
    token: str = Query(..., min_length=16),
):
    """Serves the integrity-verified merchant UPI QR only for valid, unexpired signed orders."""
    ip_addr = request.client.host if request.client else ""
    conn = get_db_connection()
    order = conn.execute(
        "SELECT * FROM payment_orders WHERE order_id = ?", (order_id,)
    ).fetchone()
    conn.close()

    if not order:
        raise HTTPException(status_code=404, detail="Checkout order not found.")
    if order["status"] != "pending":
        raise HTTPException(status_code=409, detail="Order is no longer active.")

    if datetime.now() > datetime.fromisoformat(order["expires_at"]):
        raise HTTPException(status_code=410, detail="QR session expired. Please generate a new order.")

    if not hmac.compare_digest(_hash_token(token), order["qr_token_hash"]):
        record_security_event(
            "qr_token_rejected",
            f"Invalid QR access token attempt on order {order_id}",
            ip_address=ip_addr,
            severity="warning",
        )
        raise HTTPException(status_code=403, detail="Invalid or unauthorized QR access token.")

    expected_sig = _sign_order_payload(
        order["order_id"],
        order["item_id"],
        float(order["amount_inr"]),
        order["payee_vpa"],
        order["expires_at"],
    )
    if not hmac.compare_digest(expected_sig, order["qr_signature"]):
        record_security_event(
            "qr_signature_mismatch",
            f"HMAC verification failed when serving QR for {order_id}",
            ip_address=ip_addr,
            severity="critical",
        )
        raise HTTPException(status_code=403, detail="Order security signature mismatch.")

    qr_bytes = _verify_qr_asset_integrity(ip_addr)
    return Response(
        content=qr_bytes,
        media_type="image/jpeg",
        headers={
            "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
            "Pragma": "no-cache",
            "Content-Disposition": 'inline; filename="neurachat-upi-qr.jpg"',
            "X-Content-Type-Options": "nosniff",
            "X-QR-SHA256-Prefix": MERCHANT_QR_SHA256[:12],
        },
    )


@router.post("/confirm", response_model=TransactionResponse)
def confirm_payment(req: ConfirmPaymentRequest, request: Request):
    """Verifies order signature, expiry, unique 12-digit UPI UTR (for QR), activates plan, and logs receipt."""
    ip_addr = request.client.host if request.client else ""
    if req.item_id not in PLANS:
        raise HTTPException(status_code=400, detail="Invalid item ID")

    plan = PLANS[req.item_id]
    conn = get_db_connection()

    try:
        order = conn.execute(
            "SELECT * FROM payment_orders WHERE order_id = ?", (req.order_id,)
        ).fetchone()
        if not order:
            record_security_event(
                "payment_unknown_order",
                f"Confirmation attempted for unknown order {req.order_id}",
                ip_address=ip_addr,
                severity="warning",
            )
            raise HTTPException(status_code=404, detail="Unknown checkout order. Please start checkout again.")

        if order["status"] != "pending":
            raise HTTPException(status_code=409, detail="This checkout order has already been completed or closed.")

        if order["item_id"] != req.item_id:
            raise HTTPException(status_code=400, detail="Order item mismatch detected.")

        if datetime.now() > datetime.fromisoformat(order["expires_at"]):
            conn.execute(
                "UPDATE payment_orders SET status = 'expired' WHERE order_id = ?",
                (req.order_id,),
            )
            conn.commit()
            raise HTTPException(status_code=410, detail="Checkout QR expired. Please create a fresh checkout order.")

        # Recompute & verify server HMAC signature
        expected_sig = _sign_order_payload(
            order["order_id"],
            order["item_id"],
            float(order["amount_inr"]),
            order["payee_vpa"],
            order["expires_at"],
        )
        if not hmac.compare_digest(expected_sig, order["qr_signature"]):
            record_security_event(
                "payment_hmac_tamper",
                f"Stored HMAC mismatch for order {req.order_id}",
                ip_address=ip_addr,
                severity="critical",
            )
            raise HTTPException(status_code=403, detail="Order integrity verification failed.")

        if req.qr_signature and not hmac.compare_digest(req.qr_signature.strip(), expected_sig):
            record_security_event(
                "payment_client_sig_mismatch",
                f"Client-submitted signature mismatch on order {req.order_id}",
                ip_address=ip_addr,
                severity="warning",
            )
            raise HTTPException(status_code=403, detail="Checkout session signature invalid.")

        # Verify on-disk QR file has not been tampered with
        _verify_qr_asset_integrity(ip_addr)

        cleaned_utr: Optional[str] = None
        if req.payment_method == "upi":
            raw_utr = (req.utr_number or "").strip()
            if not _UTR_PATTERN.match(raw_utr):
                raise HTTPException(
                    status_code=400,
                    detail="Please enter the exact 12-digit UPI Transaction ID / UTR from your UPI payment app.",
                )

            if req.confirmed_amount_inr is not None and abs(float(req.confirmed_amount_inr) - float(order["amount_inr"])) > 0.01:
                raise HTTPException(
                    status_code=400,
                    detail=f"Paid amount must match order total INR {float(order['amount_inr']):.2f}.",
                )

            existing_utr = conn.execute(
                """
                SELECT id FROM payment_transactions WHERE utr_number = ?
                UNION
                SELECT order_id AS id FROM payment_orders WHERE utr_number = ?
                """,
                (raw_utr, raw_utr),
            ).fetchone()
            if existing_utr:
                record_security_event(
                    "upi_utr_replay_blocked",
                    f"Duplicate UTR replay attempt ({raw_utr[-4:]}) on order {req.order_id}",
                    ip_address=ip_addr,
                    severity="warning",
                )
                raise HTTPException(
                    status_code=409,
                    detail="This 12-digit UPI UTR / Reference number has already been redeemed.",
                )
            cleaned_utr = raw_utr

        txn_id = f"txn_{uuid.uuid4().hex[:12]}"
        receipt_no = f"INV-{datetime.now().strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
        now = datetime.now().isoformat()
        order_amount = float(order["amount_inr"])
        ref_suffix = f"UTR {cleaned_utr[-4:]}" if cleaned_utr else (req.card_last4 or "WLT")

        conn.execute(
            """
            UPDATE payment_orders
            SET status = 'completed', utr_number = ?, completed_at = ?
            WHERE order_id = ? AND status = 'pending'
            """,
            (cleaned_utr, now, req.order_id),
        )

        conn.execute(
            """
            INSERT INTO payment_transactions (
                id, order_id, amount_usd, currency, item_type, item_name,
                payment_method, payment_provider, status, customer_name,
                customer_email, card_last4, utr_number, receipt_number, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                txn_id,
                req.order_id,
                order_amount,
                "INR",
                plan["type"],
                plan["name"],
                req.payment_method,
                f"upi_qr:{MERCHANT_PAYEE_VPA}" if req.payment_method == "upi" else req.payment_method,
                "completed",
                req.customer_name or "Aarav",
                req.customer_email or "aarav@neurachat.ai",
                ref_suffix,
                cleaned_utr,
                receipt_no,
                now,
            ),
        )

        acc = conn.execute("SELECT * FROM billing_accounts WHERE user_id = 'user_default'").fetchone()
        current_credits = float(acc["credit_balance_usd"]) if acc else 0.0
        current_tokens = int(acc["tokens_remaining"]) if acc else 0

        new_credits = current_credits
        new_tokens = current_tokens + plan["tokens_granted"]
        new_tier = acc["tier"] if acc else "standard"

        if plan["type"] == "subscription":
            new_tier = plan["tier"]
            new_tokens = max(new_tokens, plan["tokens_granted"])
            # Also elevate user profile tier cleanly
            conn.execute("UPDATE users SET tier = ? WHERE id = 'usr_default_aarav' OR email = ?", (new_tier, req.customer_email or ""))
        elif plan["type"] == "credits_pack":
            new_credits += order_amount

        conn.execute(
            """
            UPDATE billing_accounts
            SET tier = ?, credit_balance_usd = ?, tokens_remaining = ?, updated_at = ?
            WHERE user_id = 'user_default'
            """,
            (new_tier, new_credits, new_tokens, now),
        )

        conn.commit()
        record_security_event(
            "payment_plan_activated",
            f"Activated {plan['name']} via {req.payment_method.upper()} (order {req.order_id}, txn {txn_id})",
            user_id="user_default",
            ip_address=ip_addr,
        )
        logger.info("Payment confirmed %s for %s. Activated tier: %s", txn_id, plan["name"], new_tier)

    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        logger.error("Failed to record payment transaction: %s", e)
        raise HTTPException(status_code=500, detail=f"Payment processing error: {str(e)}")
    finally:
        conn.close()

    return TransactionResponse(
        id=txn_id,
        order_id=req.order_id,
        amount_usd=order_amount,
        currency="INR",
        item_name=plan["name"],
        item_type=plan["type"],
        payment_method=req.payment_method,
        payment_provider=f"upi_qr:{MERCHANT_PAYEE_VPA}" if req.payment_method == "upi" else req.payment_method,
        status="completed",
        customer_name=req.customer_name or "Aarav",
        customer_email=req.customer_email or "aarav@neurachat.ai",
        card_last4=ref_suffix,
        utr_number=cleaned_utr,
        receipt_number=receipt_no,
        created_at=now,
    )


@router.get("/transactions", response_model=List[TransactionResponse])
def get_transaction_history():
    """Lists all past payments, subscription receipts, and credit purchases."""
    conn = get_db_connection()
    rows = conn.execute("SELECT * FROM payment_transactions ORDER BY created_at DESC").fetchall()
    conn.close()

    results = []
    for r in rows:
        results.append(
            TransactionResponse(
                id=r["id"],
                order_id=r["order_id"],
                amount_usd=float(r["amount_usd"]),
                currency=r["currency"],
                item_name=r["item_name"],
                item_type=r["item_type"],
                payment_method=r["payment_method"],
                payment_provider=r["payment_provider"],
                status=r["status"],
                customer_name=r["customer_name"],
                customer_email=r["customer_email"],
                card_last4=r["card_last4"],
                utr_number=r["utr_number"] if "utr_number" in r.keys() else None,
                receipt_number=r["receipt_number"],
                created_at=r["created_at"],
            )
        )
    return results
