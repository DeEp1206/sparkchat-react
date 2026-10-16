import { useState } from "react";
import { api } from "../api.js";
import { resolveSoundUrl } from "../utils/soundUrl.js";
import "./PaymentModal.css";

function resolveTier(amountRupees, tiers) {
  const sorted = [...tiers].sort((a, b) => a.min - b.min);
  const match = sorted.find((t) => amountRupees >= t.min && amountRupees <= t.max);
  return match || sorted[sorted.length - 1];
}

export default function PaymentModal({ slug, tiers, soundTips = [], maxMessageLength, onClose }) {
  const [viewerName, setViewerName] = useState("");
  const [message, setMessage] = useState("");
  const [amount, setAmount] = useState(100);
  const [soundTipId, setSoundTipId] = useState("");
  const [stage, setStage] = useState("form"); // form | awaiting_payment | verifying | success | failed
  const [error, setError] = useState(null);
  const [providerOrderId, setProviderOrderId] = useState(null);
  const [clientPayload, setClientPayload] = useState(null);

  const selectedSound = soundTips.find((item) => item.id === soundTipId);
  const totalAmount = Number(amount || 0) + (selectedSound?.priceRupees || 0);
  const previewTier = resolveTier(totalAmount, tiers);

  async function submitOrder(e) {
    e.preventDefault();
    setError(null);

    if (!viewerName.trim()) return setError("Enter a name to appear on your Super Chat.");
    if (amount < 1) return setError("Enter a valid amount.");
    if (message.length > maxMessageLength) return setError(`Message must be under ${maxMessageLength} characters.`);

    setStage("verifying");
    const { ok, data } = await api.post("/payments/create", { slug, viewerName, message, amountRupees: amount, soundTipId: soundTipId || null });
    if (!ok) {
      setError(data?.error || "Could not start payment. Please try again.");
      setStage("form");
      return;
    }
    setProviderOrderId(data.providerOrderId);
    setClientPayload(data.clientPayload);
    setStage("awaiting_payment");
  }

  async function mockOutcome(outcome) {
    if (!providerOrderId) return;
    setStage("verifying");
    const { ok, data } = await api.post("/payments/mock-confirm", { providerOrderId, outcome: outcome === "pay" ? "paid" : "fail" });
    if (ok && data?.status === "created") {
      setStage("success");
    } else if (ok && data?.status === "verification_failed") {
      setStage("failed");
    } else {
      setError(data?.error || "Payment could not be verified.");
      setStage("failed");
    }
  }

  const isMock = clientPayload?.provider === "mock";

  return (
    <div className="pm-overlay">
      <div className="pm-modal">
        {stage === "form" && (
          <form onSubmit={submitOrder} className="pm-form">
            <div className="pm-header">
              <h3 className="pm-title">Send a Super Chat</h3>
              <button type="button" onClick={onClose} className="pm-close" aria-label="Close">
                ✕
              </button>
            </div>
            <input className="input" placeholder="Your name" value={viewerName} onChange={(e) => setViewerName(e.target.value)} maxLength={40} required />
            <textarea
              className="input pm-textarea"
              placeholder="Message (optional)"
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={maxMessageLength}
            />
            <p className="pm-charcount">
              {message.length}/{maxMessageLength}
            </p>
            <div>
              <label className="pm-label">Amount (₹)</label>
              <input type="number" className="input" value={amount} min={1} onChange={(e) => setAmount(Number(e.target.value))} required />
            </div>
            {soundTips.length > 0 && <div><label className="pm-label" htmlFor="pm-soundtip">Optional sound tip</label><select id="pm-soundtip" className="input" value={soundTipId} onChange={(e) => setSoundTipId(e.target.value)}><option value="">No sound tip</option>{soundTips.map((item) => <option key={item.id} value={item.id}>{item.name} · +₹{item.priceRupees}</option>)}</select>{selectedSound && <audio className="pm-audio-preview" controls preload="none" src={resolveSoundUrl(selectedSound.audioUrl)} />}</div>}
            <div className="pm-tier-preview" style={{ background: `${previewTier.color}22`, color: previewTier.color, borderColor: `${previewTier.color}55` }}>
              <span>{previewTier.label} · total ₹{totalAmount}</span>
              <span>{previewTier.durationSeconds}s on screen</span>
            </div>
            {error && <p className="pm-error">{error}</p>}
            <button type="submit" className="btn btn-primary pm-submit">
              Continue to payment
            </button>
          </form>
        )}

        {stage === "verifying" && (
          <div className="pm-center">
            <p>Verifying payment…</p>
          </div>
        )}

        {stage === "awaiting_payment" && (
          <div className="pm-center">
            <h3 className="pm-title">Complete your payment</h3>
            {isMock ? (
              <>
                <p className="pm-sandbox-note">Sandbox mode — no real money moves. Simulate the UPI gateway's response below.</p>
                <div className="pm-sandbox-buttons">
                  <button onClick={() => mockOutcome("pay")} className="btn pm-btn-success">
                    Simulate success
                  </button>
                  <button onClick={() => mockOutcome("fail")} className="btn pm-btn-fail">
                    Simulate failure
                  </button>
                </div>
              </>
            ) : (
              <p className="pm-sandbox-note">
                A UPI payment window should have opened. If it didn't, check your popup blocker. Don't close this page until
                payment completes.
              </p>
            )}
            <button onClick={onClose} className="pm-cancel">
              Cancel and close
            </button>
          </div>
        )}

        {stage === "success" && (
          <div className="pm-center">
            <p className="pm-emoji">🎉</p>
            <p className="pm-success-text">Your Super Chat is live!</p>
            <button onClick={onClose} className="pm-close-link">
              Close
            </button>
          </div>
        )}

        {stage === "failed" && (
          <div className="pm-center">
            <p className="pm-fail-text">Payment failed or could not be verified.</p>
            {error && <p className="pm-fail-detail">{error}</p>}
            <button
              onClick={() => {
                setStage("form");
                setError(null);
              }}
              className="pm-close-link"
            >
              Try again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
