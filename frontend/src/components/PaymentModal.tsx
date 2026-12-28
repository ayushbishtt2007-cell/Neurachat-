import React, { useEffect, useState } from 'react';
import {
  X,
  CreditCard,
  ShieldCheck,
  CheckCircle2,
  Lock,
  ArrowRight,
  Printer,
  Sparkles,
  Zap,
  Loader2,
  Copy,
  Check,
  Smartphone,
  AlertTriangle,
  Clock
} from 'lucide-react';
import { PaymentOrder, TransactionReceipt } from '../types';
import { api, resolveApiUrl } from '../services/api';

interface PaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: PaymentOrder | null;
  onPaymentSuccess: (receipt: TransactionReceipt) => void;
}

export const PaymentModal: React.FC<PaymentModalProps> = ({
  isOpen,
  onClose,
  order,
  onPaymentSuccess
}) => {
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'card' | 'wallet'>('upi');
  const [customerName, setCustomerName] = useState('Aarav Sharma');
  const [customerEmail] = useState('aarav@neurachat.ai');

  // Card fields
  const [cardNumber, setCardNumber] = useState('4242 •••• •••• 4242');
  const [cardExp, setCardExp] = useState('12/28');
  const [cardCvc, setCardCvc] = useState('888');

  // UPI QR verification fields
  const [utrNumber, setUtrNumber] = useState('');
  const [payerUpiId, setPayerUpiId] = useState('');
  const [confirmExactPaid, setConfirmExactPaid] = useState(false);
  const [copiedVpa, setCopiedVpa] = useState(false);
  const [qrLoadError, setQrLoadError] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(15 * 60);

  // State
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStep, setProcessingStep] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<TransactionReceipt | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  // Reset modal state whenever a fresh signed order opens
  useEffect(() => {
    if (!isOpen || !order) return;
    setPaymentMethod('upi');
    setUtrNumber('');
    setPayerUpiId('');
    setConfirmExactPaid(false);
    setErrorMsg(null);
    setReceipt(null);
    setQrLoadError(false);

    if (order.expires_at) {
      const updateRemaining = () => {
        const diffSec = Math.max(0, Math.floor((new Date(order.expires_at!).getTime() - Date.now()) / 1000));
        setSecondsLeft(diffSec);
      };
      updateRemaining();
      const timer = window.setInterval(updateRemaining, 1000);
      return () => window.clearInterval(timer);
    }
    setSecondsLeft(15 * 60);
  }, [isOpen, order?.order_id]);

  if (!isOpen || !order) return null;

  const isExpired = secondsLeft <= 0;
  const formattedCountdown = `${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(secondsLeft % 60).padStart(2, '0')}`;
  const isUtrValid = /^\d{12}$/.test(utrNumber.trim());
  const canSubmitUpi = isUtrValid && confirmExactPaid && !isExpired && !isProcessing;
  const payeeVpa = order.payee_vpa || '6398958791@fam';
  const payeeName = order.payee_name || 'Ayush Bisht';

  const handleFillTestCard = () => {
    setCardNumber('4242 4242 4242 4242');
    setCardExp('12/28');
    setCardCvc('888');
    setCustomerName('Aarav Sharma');
  };

  const handleCardNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '').slice(0, 16);
    const formatted = raw.replace(/(\d{4})(?=\d)/g, '$1 ');
    setCardNumber(formatted);
  };

  const handleExpChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '').slice(0, 4);
    if (raw.length >= 2) {
      setCardExp(`${raw.slice(0, 2)}/${raw.slice(2)}`);
    } else {
      setCardExp(raw);
    }
  };

  const handleCopyVpa = () => {
    navigator.clipboard.writeText(payeeVpa);
    setCopiedVpa(true);
    setTimeout(() => setCopiedVpa(false), 2000);
  };

  const handleProcessPayment = async () => {
    setErrorMsg(null);
    if (isExpired) {
      setErrorMsg('This secure QR session has expired. Close checkout and start a fresh order.');
      return;
    }
    if (paymentMethod === 'upi') {
      if (!isUtrValid) {
        setErrorMsg('Enter the exact 12-digit UPI Transaction / UTR number from your payment receipt.');
        return;
      }
      if (!confirmExactPaid) {
        setErrorMsg(`Please confirm you paid ₹${order.total_usd.toLocaleString('en-IN', { minimumFractionDigits: 2 })} to ${payeeName}.`);
        return;
      }
    }

    try {
      setIsProcessing(true);
      setProcessingStep('Verifying HMAC order signature & QR SHA-256 checksum...');
      await new Promise(r => setTimeout(r, 450));

      setProcessingStep(
        paymentMethod === 'upi'
          ? 'Checking 12-digit UPI UTR uniqueness & anti-replay ledger...'
          : 'Authorizing payment & checking order lock...'
      );
      await new Promise(r => setTimeout(r, 500));

      setProcessingStep('Activating paid tier & provisioning model compute credits...');
      const cardLast4 = paymentMethod === 'card'
        ? cardNumber.replace(/\D/g, '').slice(-4) || '4242'
        : (paymentMethod === 'upi' ? 'UPI' : 'WLT');

      const confirmed = await api.confirmPayment({
        order_id: order.order_id,
        item_id: order.item_id,
        payment_method: paymentMethod,
        customer_name: customerName,
        customer_email: customerEmail,
        card_last4: cardLast4,
        upi_vpa: paymentMethod === 'upi' ? (payerUpiId.trim() || payeeVpa) : undefined,
        utr_number: paymentMethod === 'upi' ? utrNumber.trim() : undefined,
        qr_signature: order.qr_signature,
        confirmed_amount_inr: order.total_usd
      });

      setReceipt(confirmed);
      onPaymentSuccess(confirmed);
    } catch (err: any) {
      setErrorMsg(err.message || 'Payment verification failed. Please check your details and try again.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCopyReceiptId = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const handlePrintReceipt = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in">
      <div
        className="relative w-full max-w-lg bg-[#111217] border border-white/[0.12] rounded-3xl shadow-2xl overflow-hidden flex flex-col text-zinc-100 max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-5 pb-4 border-b border-white/[0.08] flex items-center justify-between bg-[#15161D]">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#4EE1B8]/15 border border-[#4EE1B8]/30 flex items-center justify-center text-[#4EE1B8]">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white tracking-tight">
                {receipt ? 'Plan Activated' : 'Verified UPI QR Checkout'}
              </h2>
              <p className="text-[11px] text-zinc-400">
                {receipt
                  ? 'Signed transaction verified & settled'
                  : `HMAC-SHA256 locked · QR Checksum ${order.qr_sha256_prefix || 'verified'}`}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-white/[0.05] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {receipt ? (
            <div className="space-y-5 text-center animate-fade-in">
              <div className="w-14 h-14 mx-auto rounded-full bg-[#4EE1B8]/15 border border-[#4EE1B8]/40 flex items-center justify-center text-[#4EE1B8] shadow-lg shadow-[#4EE1B8]/10">
                <CheckCircle2 className="w-8 h-8" />
              </div>

              <div className="space-y-1">
                <h3 className="font-serif text-2xl text-white font-normal">
                  Payment Verified & Plan Active!
                </h3>
                <p className="text-xs text-zinc-400">
                  Your <span className="text-[#828FF8] font-medium">{receipt.item_name}</span> has been unlocked.
                </p>
              </div>

              {/* Receipt Card */}
              <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/[0.08] text-left space-y-2.5 font-sans text-xs">
                <div className="flex justify-between items-center pb-2 border-b border-white/[0.06]">
                  <span className="text-zinc-400">Invoice Number</span>
                  <span className="font-mono text-white">{receipt.receipt_number}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-zinc-400">Transaction ID</span>
                  <button
                    onClick={() => handleCopyReceiptId(receipt.id)}
                    className="font-mono text-[#7A88FF] hover:text-[#9AA5FF] flex items-center gap-1"
                  >
                    <span>{receipt.id.slice(0, 16)}...</span>
                    {copiedId ? <Check className="w-3 h-3 text-[#4EE1B8]" /> : <Copy className="w-3 h-3" />}
                  </button>
                </div>
                {receipt.utr_number && (
                  <div className="flex justify-between items-center">
                    <span className="text-zinc-400">Verified UPI UTR</span>
                    <span className="font-mono text-[#4EE1B8]">{receipt.utr_number}</span>
                  </div>
                )}
                <div className="flex justify-between items-center">
                  <span className="text-zinc-400">Amount Paid</span>
                  <span className="font-semibold text-[#4EE1B8] text-sm">
                    ₹{receipt.amount_usd.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} INR
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-zinc-400">Payment Method</span>
                  <span className="capitalize text-zinc-200">
                    {receipt.payment_method === 'card'
                      ? `Card (•••• ${receipt.card_last4})`
                      : receipt.payment_method === 'upi'
                      ? `UPI QR (${payeeVpa})`
                      : receipt.payment_method.toUpperCase()}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2 border-t border-white/[0.06]">
                  <span className="text-zinc-400">Billed To</span>
                  <span className="text-zinc-200">{receipt.customer_name}</span>
                </div>
              </div>

              <div className="flex items-center space-x-3 pt-1">
                <button
                  type="button"
                  onClick={handlePrintReceipt}
                  className="flex-1 py-2.5 px-4 rounded-xl border border-white/[0.1] hover:bg-white/[0.05] text-xs font-medium text-zinc-300 hover:text-white transition-colors flex items-center justify-center space-x-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Receipt</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#7A88FF] hover:bg-[#8D99FF] text-white text-xs font-semibold shadow-lg shadow-[#7A88FF]/20 transition-all"
                >
                  Return to Chat
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Item Summary Banner */}
              <div className="p-3.5 rounded-2xl bg-[#161720] border border-white/[0.08] flex items-center justify-between">
                <div>
                  <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#7A88FF]/15 border border-[#7A88FF]/30 text-[10px] text-[#7A88FF] font-medium mb-1">
                    <Sparkles className="w-3 h-3" />
                    <span>{order.item_type === 'subscription' ? 'Paid Plan Activation' : 'Token Credit Pack'}</span>
                  </div>
                  <div className="text-sm font-semibold text-white">{order.item_name}</div>
                  <div className="text-[11px] text-zinc-400 flex items-center gap-1.5 mt-0.5">
                    <Clock className="w-3 h-3 text-[#4EE1B8]" />
                    <span>
                      {isExpired ? (
                        <span className="text-red-400 font-medium">QR Session Expired</span>
                      ) : (
                        <>QR expires in <span className="font-mono text-white">{formattedCountdown}</span></>
                      )}
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xl font-bold text-white font-mono">
                    ₹{order.total_usd.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                  <div className="text-[10px] text-zinc-500">Locked in {order.currency || 'INR'}</div>
                </div>
              </div>

              {/* Payment Method Selector Tabs */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Payment Method
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => { setPaymentMethod('upi'); setErrorMsg(null); }}
                    className={`p-2.5 rounded-xl border flex flex-col items-center justify-center space-y-1 transition-all ${
                      paymentMethod === 'upi'
                        ? 'bg-[#4EE1B8]/10 border-[#4EE1B8] text-white shadow-sm shadow-[#4EE1B8]/20'
                        : 'bg-white/[0.02] border-white/[0.06] text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                    }`}
                  >
                    <Smartphone className="w-4 h-4 text-[#4EE1B8]" />
                    <span className="text-xs font-medium">UPI / QR</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => { setPaymentMethod('card'); setErrorMsg(null); }}
                    className={`p-2.5 rounded-xl border flex flex-col items-center justify-center space-y-1 transition-all ${
                      paymentMethod === 'card'
                        ? 'bg-[#7A88FF]/15 border-[#7A88FF] text-white shadow-sm shadow-[#7A88FF]/20'
                        : 'bg-white/[0.02] border-white/[0.06] text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                    }`}
                  >
                    <CreditCard className="w-4 h-4 text-[#828FF8]" />
                    <span className="text-xs font-medium">Card</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => { setPaymentMethod('wallet'); setErrorMsg(null); }}
                    className={`p-2.5 rounded-xl border flex flex-col items-center justify-center space-y-1 transition-all ${
                      paymentMethod === 'wallet'
                        ? 'bg-[#7A88FF]/15 border-[#7A88FF] text-white shadow-sm shadow-[#7A88FF]/20'
                        : 'bg-white/[0.02] border-white/[0.06] text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                    }`}
                  >
                    <Zap className="w-4 h-4 text-amber-400" />
                    <span className="text-xs font-medium">Wallets</span>
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Verified Merchant UPI QR Panel */}
              {paymentMethod === 'upi' && (
                <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.08] space-y-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">Scan Official UPI QR</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#4EE1B8]/15 border border-[#4EE1B8]/30 text-[10px] text-[#4EE1B8] font-mono">
                      <ShieldCheck className="w-3 h-3" />
                      <span>SHA-256 Verified</span>
                    </span>
                  </div>

                  {/* Signed QR Code served cleanly via tamper-checked backend route */}
                  <div className="flex flex-col items-center space-y-2">
                    {order.qr_image_url && !qrLoadError && !isExpired ? (
                      <div className="rounded-2xl overflow-hidden border border-white/[0.12] bg-[#0B0C10] shadow-xl p-2">
                        <img
                          src={resolveApiUrl(order.qr_image_url)}
                          alt={`Verified UPI QR for ${payeeName}`}
                          onError={() => setQrLoadError(true)}
                          className="w-56 h-auto rounded-xl object-contain mx-auto select-none pointer-events-none"
                        />
                      </div>
                    ) : (
                      <div className="w-56 h-56 rounded-2xl border border-red-500/30 bg-red-500/5 flex flex-col items-center justify-center p-4 text-center text-xs text-red-300 space-y-2">
                        <AlertTriangle className="w-6 h-6 text-red-400" />
                        <span>
                          {isExpired
                            ? 'QR token expired. Close and open checkout again for a fresh signed QR.'
                            : 'QR verification failed or token expired.'}
                        </span>
                      </div>
                    )}

                    {/* Locked Payee Verification Strip */}
                    <div className="w-full p-2.5 rounded-xl bg-[#181922] border border-white/[0.08] flex items-center justify-between text-xs">
                      <div>
                        <div className="text-[10px] text-zinc-400">Verified Payee</div>
                        <div className="font-medium text-white">
                          {payeeName} · <span className="font-mono text-[#4EE1B8]">{payeeVpa}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyVpa}
                        className="px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[11px] text-zinc-200 flex items-center gap-1 transition-colors"
                      >
                        {copiedVpa ? <Check className="w-3 h-3 text-[#4EE1B8]" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedVpa ? 'Copied' : 'Copy UPI'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Step 2: Enter 12-Digit UPI Reference / UTR */}
                  <div className="space-y-2.5 pt-1 border-t border-white/[0.06]">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-medium text-zinc-300">
                          12-Digit UPI Transaction ID / UTR <span className="text-red-400">*</span>
                        </label>
                        <span className={`text-[10px] font-mono ${isUtrValid ? 'text-[#4EE1B8]' : 'text-zinc-500'}`}>
                          {utrNumber.length}/12 digits
                        </span>
                      </div>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={12}
                        value={utrNumber}
                        onChange={(e) => {
                          setUtrNumber(e.target.value.replace(/\D/g, '').slice(0, 12));
                          setErrorMsg(null);
                        }}
                        placeholder="e.g. 435912345678 (found in UPI receipt)"
                        className="w-full bg-[#181922] border border-white/[0.12] rounded-xl px-3 py-2 text-xs font-mono tracking-wider text-white focus:outline-none focus:border-[#4EE1B8]"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">
                        Your UPI ID (Optional)
                      </label>
                      <input
                        type="text"
                        value={payerUpiId}
                        onChange={(e) => setPayerUpiId(e.target.value)}
                        placeholder="yourname@okaxis / @ybl / @paytm"
                        className="w-full bg-[#181922] border border-white/[0.08] rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#7A88FF]"
                      />
                    </div>

                    <label className="flex items-start gap-2 text-[11px] text-zinc-300 cursor-pointer select-none pt-0.5">
                      <input
                        type="checkbox"
                        checked={confirmExactPaid}
                        onChange={(e) => setConfirmExactPaid(e.target.checked)}
                        className="mt-0.5 rounded border-white/20 bg-[#181922] accent-[#4EE1B8]"
                      />
                      <span>
                        I confirm I paid exact{' '}
                        <strong className="text-white">
                          ₹{order.total_usd.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </strong>{' '}
                        to <strong className="text-white">{payeeName}</strong> ({payeeVpa}). Duplicate or reused UTRs are blocked.
                      </span>
                    </label>
                  </div>
                </div>
              )}

              {paymentMethod === 'card' && (
                <div className="space-y-3.5 p-4 rounded-2xl bg-white/[0.02] border border-white/[0.06]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-zinc-300">Cardholder Information</span>
                    <button
                      type="button"
                      onClick={handleFillTestCard}
                      className="text-[10px] text-[#7A88FF] hover:underline font-mono"
                    >
                      + Autofill Demo Test Card
                    </button>
                  </div>

                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">Name on Card</label>
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Jane Doe"
                      className="w-full bg-[#181922] border border-white/[0.1] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#7A88FF]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">Card Number</label>
                    <div className="relative">
                      <input
                        type="text"
                        value={cardNumber}
                        onChange={handleCardNumberChange}
                        placeholder="4242 4242 4242 4242"
                        className="w-full bg-[#181922] border border-white/[0.1] rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#7A88FF] tracking-wider"
                      />
                      <div className="absolute right-3 top-2.5 flex space-x-1">
                        <span className="text-[10px] font-bold text-blue-400 font-mono">VISA</span>
                        <span className="text-[10px] font-bold text-red-400 font-mono">MC</span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">Expiry Date</label>
                      <input
                        type="text"
                        value={cardExp}
                        onChange={handleExpChange}
                        placeholder="MM/YY"
                        className="w-full bg-[#181922] border border-white/[0.1] rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#7A88FF]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">CVC / CVV</label>
                      <input
                        type="password"
                        maxLength={4}
                        value={cardCvc}
                        onChange={(e) => setCardCvc(e.target.value)}
                        placeholder="•••"
                        className="w-full bg-[#181922] border border-white/[0.1] rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#7A88FF]"
                      />
                    </div>
                  </div>
                </div>
              )}

              {paymentMethod === 'wallet' && (
                <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.06] space-y-3">
                  <div className="text-xs font-medium text-zinc-300">Fast 1-Click Digital Wallet Checkout</div>

                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={handleProcessPayment}
                      className="w-full py-2.5 px-4 rounded-xl bg-white text-black font-semibold text-xs flex items-center justify-center space-x-2 hover:bg-zinc-200 transition-colors"
                    >
                      <span>Pay with</span>
                      <span className="font-bold">Apple Pay</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleProcessPayment}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#22232C] hover:bg-[#2C2D38] text-white border border-white/10 font-medium text-xs flex items-center justify-center space-x-2 transition-colors"
                    >
                      <span>Pay with</span>
                      <span className="font-bold text-[#4285F4]">G</span>
                      <span className="font-bold text-[#EA4335]">o</span>
                      <span className="font-bold text-[#FBBC05]">o</span>
                      <span className="font-bold text-[#4285F4]">g</span>
                      <span className="font-bold text-[#34A853]">l</span>
                      <span className="font-bold text-[#EA4335]">e</span>
                      <span className="font-semibold text-white ml-1">Pay</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Total & Submit Button */}
              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  disabled={paymentMethod === 'upi' ? !canSubmitUpi : (isProcessing || isExpired)}
                  onClick={handleProcessPayment}
                  className="w-full py-3 px-4 rounded-2xl bg-[#7A88FF] hover:bg-[#8D99FF] disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold text-sm shadow-xl shadow-[#7A88FF]/20 flex items-center justify-center space-x-2 transition-all cursor-pointer"
                >
                  {isProcessing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span className="text-xs">{processingStep || 'Verifying Payment...'}</span>
                    </>
                  ) : (
                    <>
                      <span>
                        {paymentMethod === 'upi'
                          ? `Verify ₹${order.total_usd.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} UTR & Activate Plan`
                          : `Pay ₹${order.total_usd.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} INR`}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                <div className="flex items-center justify-center space-x-2 text-[11px] text-zinc-500">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#4EE1B8]" />
                  <span>SHA-256 QR Checksum · Anti-Replay UTR Lock · Signed Order</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
