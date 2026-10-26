import { useEffect, useMemo, useState } from "react";
import { api } from "../api.js";
import { resolveSoundUrl } from "../utils/soundUrl.js";
import "./PaymentModal.css";

function resolveTier(amountRupees, tiers = []) {
  const sorted = [...tiers].sort((a, b) => a.min - b.min);
  return sorted.find((tier) => amountRupees >= tier.min && amountRupees <= tier.max) || (sorted.length && amountRupees < sorted[0].min ? sorted[0] : sorted[sorted.length - 1]) || {
    label: "Supporter", color: "#1565c0", durationSeconds: 10, messageDurationSeconds: 5,
  };
}

export default function PaymentModal({ slug, tiers, soundTips = [], superStickers = [], maxMessageLength, supporter, onClose }) {
  const [mode, setMode] = useState("superchat");
  const [stickerCategory, setStickerCategory] = useState("classic");
  const [selectedStickerId, setSelectedStickerId] = useState("");
  const [message, setMessage] = useState("");
  const [amount, setAmount] = useState(100);
  const [soundTipId, setSoundTipId] = useState("");
  const [stage, setStage] = useState("form"); // form | awaiting_payment | verifying | success | failed
  const [error, setError] = useState(null);
  const [providerOrderId, setProviderOrderId] = useState(null);
  const [clientPayload, setClientPayload] = useState(null);
  const [orderMode, setOrderMode] = useState("superchat");
  const [youpiReady, setYoupiReady] = useState(false);
  const [youpiError, setYoupiError] = useState("");
  const [youpiCheckoutOpened, setYoupiCheckoutOpened] = useState(false);

  const selectedSound = soundTips.find((item) => item.id === soundTipId);
  const selectedSticker = superStickers.find((item) => item.id === selectedStickerId);
  const totalAmount = mode === "sticker"
    ? (selectedSticker?.priceRupees || 0)
    : Number(amount || 0) + (selectedSound?.priceRupees || 0);
  const previewTier = resolveTier(totalAmount || 1, tiers);
  const visibleStickers = useMemo(
    () => superStickers.filter((sticker) => (sticker.animated ? "animated" : "classic") === stickerCategory),
    [superStickers, stickerCategory],
  );

  async function submitOrder(e) {
    e.preventDefault();
    setError(null);

    if (!supporter?.id) return setError("Sign in with your supporter account before sending support.");
    if (mode === "sticker" && !selectedSticker) return setError("Choose a Super Sticker first.");
    if (mode === "superchat" && amount < 1) return setError("Enter a valid amount.");
    if (message.length > maxMessageLength) return setError(`Message must be under ${maxMessageLength}-character limit.`);

    setOrderMode(mode);
    setStage("verifying");
    const { ok, data } = await api.post("/payments/create", {
      slug,
      viewerName: supporter.displayName,
      message: mode === "sticker" ? "" : message,
      amountRupees: mode === "sticker" ? selectedSticker.priceRupees : amount,
      soundTipId: mode === "superchat" ? (soundTipId || null) : null,
      superStickerId: mode === "sticker" ? selectedSticker.id : null,
    });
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
  const isYoupi = clientPayload?.provider === "youpi";

  useEffect(() => {
    if (stage !== "awaiting_payment" || !isYoupi || !clientPayload) return undefined;
    let script = document.querySelector('script[data-sparkchat-youpi="true"]');
    const markReady = () => setYoupiReady(Boolean(window.Youpi?.pay));
    if (window.Youpi?.pay) {
      markReady();
      return undefined;
    }
    let appendScript = false;
    if (!script) {
      script = document.createElement("script");
      script.src = clientPayload.scriptUrl;
      script.dataset.youpiKey = clientPayload.publicKey;
      script.dataset.currency = "INR";
      script.dataset.sparkchatYoupi = "true";
      script.async = true;
      appendScript = true;
    }
    const onLoad = () => {
      if (window.Youpi?.pay) markReady();
      else setYoupiError("YouPI checkout loaded, but its payment API was not found.");
    };
    const onError = () => setYoupiError("Could not load the YouPI checkout script.");
    script.addEventListener("load", onLoad);
    script.addEventListener("error", onError);
    if (appendScript) document.head.appendChild(script);
    return () => {
      script?.removeEventListener("load", onLoad);
      script?.removeEventListener("error", onError);
    };
  }, [stage, isYoupi, clientPayload]);

  useEffect(() => {
    if (!youpiCheckoutOpened || !providerOrderId) return undefined;
    let cancelled = false;
    let timer;
    async function poll() {
      for (let attempt = 0; attempt < 150 && !cancelled; attempt += 1) {
        const { ok, data } = await api.get(`/payments/${encodeURIComponent(providerOrderId)}/status`);
        if (ok && data?.status === "verified") {
          setStage("success");
          return;
        }
        if (ok && data?.status === "failed") {
          setStage("failed");
          return;
        }
        await new Promise((resolve) => { timer = setTimeout(resolve, 2000); });
      }
      if (!cancelled) {
        setError("SparkChat has not received YouPI's signed payment confirmation yet. You can retry after checking the payment status.");
        setStage("awaiting_payment");
        setYoupiCheckoutOpened(false);
      }
    }
    poll();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [youpiCheckoutOpened, providerOrderId]);

  function openYoupiCheckout() {
    if (!window.Youpi?.pay || !clientPayload) return setYoupiError("YouPI checkout is not ready yet.");
    setError(null);
    try {
      window.Youpi.pay({
        order_id: clientPayload.orderId,
        amount: clientPayload.amountRupees,
        currency: "INR",
        name: "SparkChat Super Chat",
        description: "Support a live streamer",
        handler: () => {}, // The signed server webhook, not this callback, confirms payment.
        onClose: () => {},
      });
      setYoupiCheckoutOpened(true);
      setStage("verifying");
    } catch {
      setYoupiError("Could not open the YouPI checkout. Please try again.");
    }
  }

  return (
    <div className="pm-overlay">
      <div className="pm-modal">
        {stage === "form" && (
          <form onSubmit={submitOrder} className="pm-form">
            <div className="pm-header">
              <h3 className="pm-title">Support the streamer</h3>
              <button type="button" onClick={onClose} className="pm-close" aria-label="Close">✕</button>
            </div>

            <div className="pm-mode-tabs" role="tablist" aria-label="Choose support type">
              <button type="button" role="tab" aria-selected={mode === "superchat"} className={mode === "superchat" ? "pm-mode-tab active" : "pm-mode-tab"} onClick={() => { setMode("superchat"); setError(null); }}>
                ♥ <span>Super Chat</span>
              </button>
              <button type="button" role="tab" aria-selected={mode === "sticker"} className={mode === "sticker" ? "pm-mode-tab active" : "pm-mode-tab"} onClick={() => { setMode("sticker"); setError(null); }}>
                ✨ <span>Super Sticker</span>
              </button>
            </div>

            {mode === "sticker" && (
              <section className="pm-stickers" aria-label="Choose a Super Sticker">
                <div className="pm-sticker-categories" role="tablist" aria-label="Sticker style">
                  <button type="button" role="tab" aria-selected={stickerCategory === "classic"} className={stickerCategory === "classic" ? "active" : ""} onClick={() => setStickerCategory("classic")}>Classic <small>static</small></button>
                  <button type="button" role="tab" aria-selected={stickerCategory === "animated"} className={stickerCategory === "animated" ? "active" : ""} onClick={() => setStickerCategory("animated")}>Animated <small>animated</small></button>
                </div>
                <div className="pm-sticker-grid">
                  {visibleStickers.map((sticker) => (
                    <button key={sticker.id} type="button" aria-pressed={selectedStickerId === sticker.id} className={`pm-sticker ${sticker.animated ? "animated" : ""} ${selectedStickerId === sticker.id ? "selected" : ""}`} onClick={() => { setSelectedStickerId(sticker.id); setError(null); }} title={`${sticker.name} · ₹${sticker.priceRupees}`}>
                      <span className="pm-sticker-emoji" aria-hidden="true">{sticker.emoji}</span>
                      <span className="pm-sticker-name">{sticker.name}</span>
                      <strong>₹{sticker.priceRupees}</strong>
                    </button>
                  ))}
                  {!visibleStickers.length && <p className="pm-sticker-empty">Stickers are loading…</p>}
                </div>
              </section>
            )}

            <div className="pm-supporter-identity"><span>Supporting as</span><strong>{supporter?.displayName || "Supporter"}</strong><small>@{supporter?.uniqueId || "sign in required"}</small></div>
            {mode === "superchat" && (
              <label className="pm-field">
                <span>Message <small>(optional)</small></span>
                <textarea className="input pm-textarea" placeholder="Write a message…" rows={2} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={maxMessageLength} />
              </label>
            )}
            {mode === "superchat" && (
              <>
                <label className="pm-field">
                  <span>Amount (₹)</span>
                  <input type="number" className="input" value={amount} min={1} max={100000} onChange={(e) => setAmount(Number(e.target.value))} required />
                </label>
                {soundTips.length > 0 && <label className="pm-field"><span>Optional sound tip</span><select className="input" value={soundTipId} onChange={(e) => setSoundTipId(e.target.value)}><option value="">No sound tip</option>{soundTips.map((item) => <option key={item.id} value={item.id}>{item.name} · +₹{item.priceRupees}</option>)}</select>{selectedSound && <audio className="pm-audio-preview" controls preload="none" src={resolveSoundUrl(selectedSound.audioUrl)} />}</label>}
              </>
            )}

            <div className="pm-order-summary">
              {mode === "sticker"
                ? <span className="pm-summary-sticker">{selectedSticker ? `${selectedSticker.emoji} ${selectedSticker.name} · ${selectedSticker.animated ? 50 : 30}s on screen` : "Choose a sticker · Classic 30s / Animated 50s"}</span>
                : <span>{previewTier.messageDurationSeconds ?? 5}s message · name stays for {previewTier.durationSeconds}s</span>}
              <strong>₹{totalAmount || "—"}</strong>
            </div>
            {error && <p className="pm-error">{error}</p>}
            <button type="submit" className="btn btn-primary pm-submit" disabled={mode === "sticker" && !selectedSticker}>
              Continue · {totalAmount ? `₹${totalAmount}` : "Choose a sticker"}
            </button>
          </form>
        )}

        {stage === "verifying" && <div className="pm-center"><p>{isYoupi ? "Waiting for YouPI's signed server confirmation…" : "Verifying payment…"}</p></div>}

        {stage === "awaiting_payment" && (
          <div className="pm-center">
            <h3 className="pm-title">Complete your payment</h3>
            {isMock ? <><p className="pm-sandbox-note">Sandbox mode — no real money moves. Simulate the payment result below.</p><div className="pm-sandbox-buttons"><button onClick={() => mockOutcome("pay")} className="btn pm-btn-success">Simulate success</button><button onClick={() => mockOutcome("fail")} className="btn pm-btn-fail">Simulate failure</button></div></> : isYoupi ? <><p className="pm-sandbox-note">Experimental YouPI checkout. It may move real UPI money. Use only an account and amount you are allowed to test with. SparkChat shows the alert only after its server receives YouPI’s signed webhook.</p>{youpiError && <p className="pm-error">{youpiError}</p>}<button type="button" onClick={openYoupiCheckout} disabled={!youpiReady} className="btn btn-primary pm-submit">{youpiReady ? "Open YouPI checkout" : "Loading YouPI checkout…"}</button></> : <p className="pm-sandbox-note">A UPI payment window should have opened. If it didn’t, check your popup blocker. Don’t close this page until payment completes.</p>}
            <button onClick={onClose} className="pm-cancel">Cancel and close</button>
          </div>
        )}

        {stage === "success" && <div className="pm-center"><p className="pm-emoji">{orderMode === "sticker" ? selectedSticker?.emoji || "✨" : "🎉"}</p><p className="pm-success-text">{orderMode === "sticker" ? "Your Super Sticker is live!" : "Your Super Chat is live!"}</p><button onClick={onClose} className="pm-close-link">Close</button></div>}

        {stage === "failed" && <div className="pm-center"><p className="pm-fail-text">Payment failed or could not be verified.</p>{error && <p className="pm-fail-detail">{error}</p>}<button onClick={() => { setStage("form"); setError(null); }} className="pm-close-link">Try again</button></div>}
      </div>
    </div>
  );
}
