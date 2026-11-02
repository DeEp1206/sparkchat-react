import { useEffect, useMemo, useState } from "react";
import { api } from "../api.js";
import "./FeatureStore.css";

const expiryLabel = (value) => value ? new Date(value).toLocaleDateString() : "";

function productExpiry(product, entitlements) {
  const keys = product.kind === "theme" ? [product.featureKey, "all_features"] : [product.featureKey];
  const active = keys.map((key) => entitlements?.[key]).filter((expiresAt) => expiresAt && Date.parse(expiresAt) > Date.now());
  return active.sort((a, b) => Date.parse(b) - Date.parse(a))[0] || null;
}

export default function FeatureStore({ products = [], entitlements = {}, recentOrders = [], requestedProductId, onClearRequested, onRefresh }) {
  const [selectedProductId, setSelectedProductId] = useState("");
  const [stage, setStage] = useState("idle");
  const [order, setOrder] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [youpiReady, setYoupiReady] = useState(false);
  const [focusedProductId, setFocusedProductId] = useState("");

  const selectedProduct = useMemo(() => products.find((product) => product.productId === selectedProductId), [products, selectedProductId]);
  const isYoupi = order?.clientPayload?.provider === "youpi";
  const isMock = order?.clientPayload?.provider === "mock";

  useEffect(() => {
    if (!requestedProductId) return;
    setSelectedProductId(requestedProductId);
    setFocusedProductId(requestedProductId);
    setStage("idle");
    setError("");
    onClearRequested?.();
  }, [requestedProductId, onClearRequested]);

  useEffect(() => {
    if (stage !== "awaiting_payment" || !isYoupi || !order?.clientPayload) return undefined;
    let script = document.querySelector('script[data-sparkchat-youpi="true"]');
    const markReady = () => setYoupiReady(Boolean(window.Youpi?.pay));
    if (window.Youpi?.pay) {
      markReady();
      return undefined;
    }
    let appendScript = false;
    if (!script) {
      script = document.createElement("script");
      script.src = order.clientPayload.scriptUrl;
      script.dataset.youpiKey = order.clientPayload.publicKey;
      script.dataset.currency = "INR";
      script.dataset.sparkchatYoupi = "true";
      script.async = true;
      appendScript = true;
    }
    const onLoad = () => window.Youpi?.pay ? markReady() : setError("YouPI checkout loaded, but its payment API was not found.");
    const onError = () => setError("Could not load the YouPI checkout script.");
    script.addEventListener("load", onLoad);
    script.addEventListener("error", onError);
    if (appendScript) document.head.appendChild(script);
    return () => {
      script?.removeEventListener("load", onLoad);
      script?.removeEventListener("error", onError);
    };
  }, [stage, isYoupi, order]);

  useEffect(() => {
    if (stage !== "verifying" || !order?.providerOrderId) return undefined;
    let cancelled = false;
    let timer;
    async function poll() {
      for (let attempt = 0; attempt < 150 && !cancelled; attempt += 1) {
        const result = await api.get(`/entitlements/orders/${encodeURIComponent(order.providerOrderId)}/status`);
        if (result.ok && result.data?.status === "verified") {
          setStage("success");
          setNotice(`${selectedProduct?.name || "Feature"} is unlocked until ${expiryLabel(result.data.expiresAt)}.`);
          await onRefresh?.();
          return;
        }
        if (result.ok && result.data?.status === "failed") {
          setStage("failed");
          return;
        }
        await new Promise((resolve) => { timer = setTimeout(resolve, 2000); });
      }
      if (!cancelled) {
        setError("Payment is still waiting for the signed provider confirmation. You can check again later.");
        setStage("awaiting_payment");
      }
    }
    poll();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [stage, order, onRefresh, selectedProduct]);

  async function createOrder() {
    if (!selectedProduct) return;
    setError("");
    setNotice("");
    const result = await api.post("/entitlements/orders", { productId: selectedProduct.productId });
    if (!result.ok) {
      setError(result.data?.error || "Could not start this purchase.");
      return;
    }
    setOrder(result.data);
    setStage("awaiting_payment");
  }

  async function confirmMock(outcome) {
    setStage("verifying");
    const result = await api.post("/payments/mock-confirm", { providerOrderId: order.providerOrderId, outcome });
    if (!result.ok) {
      setError(result.data?.error || "Could not simulate the payment result.");
      setStage("failed");
      return;
    }
    if (result.data?.status === "created") {
      setStage("success");
      setNotice("Feature purchase confirmed. Access is active now.");
      await onRefresh?.();
    } else {
      setStage("failed");
    }
  }

  function openYoupiCheckout() {
    if (!window.Youpi?.pay || !order?.clientPayload) return setError("YouPI checkout is not ready yet.");
    setError("");
    try {
      window.Youpi.pay({
        order_id: order.clientPayload.orderId,
        amount: order.clientPayload.amountRupees,
        currency: "INR",
        name: "SparkChat streamer features",
        description: selectedProduct?.name || "Streamer feature access",
        handler: () => {},
        onClose: () => {},
      });
      setStage("verifying");
    } catch {
      setError("Could not open the YouPI checkout. Please try again.");
    }
  }

  function chooseProduct(product) {
    setSelectedProductId(product.productId);
    setOrder(null);
    setStage("idle");
    setError("");
  }

  return <section className="feature-store card" aria-labelledby="feature-store-title">
    <div className="feature-store-heading">
      <div>
        <p className="feature-store-eyebrow">STREAMER FEATURES</p>
        <h2 id="feature-store-title">Plans and unlocks</h2>
        <p>Choose a six-month feature unlock or get everything for one month. Renew manually when you want to keep access.</p>
      </div>
    </div>

    {notice && <p className="feature-store-notice" role="status">{notice}</p>}
    {error && <p className="feature-store-error" role="alert">{error}</p>}

    <div className="feature-product-grid">
      {products.filter((product) => !focusedProductId || product.productId === focusedProductId).map((product) => {
        const expiresAt = productExpiry(product, entitlements);
        const active = Boolean(expiresAt);
        return <article key={product.productId} className={`feature-product ${product.kind === "bundle" ? "feature-product-bundle" : ""} ${selectedProductId === product.productId ? "feature-product-selected" : ""}`}>
          {product.kind === "bundle" && <span className="feature-product-badge">50% off</span>}
          <h3>{product.name}</h3>
          <p>{product.description}</p>
          <div className="feature-product-price">
            {product.regularPriceRupees && <del>₹{product.regularPriceRupees}</del>}
            <strong>₹{product.amountRupees}</strong>
            <span>/{product.durationMonths === 1 ? "month" : `${product.durationMonths} months`}</span>
          </div>
          <p className="feature-product-access">{active ? `Active until ${expiryLabel(expiresAt)}` : "Not active"}</p>
          {product.kind === "bundle" && <small className="feature-product-renewal">Manual renewal. No automatic charges.</small>}
          <button type="button" className={selectedProductId === product.productId ? "btn btn-primary" : "btn btn-ghost"} onClick={() => chooseProduct(product)}>
            {active ? "Renew / extend" : "Choose plan"}
          </button>
          {selectedProductId === product.productId && stage === "idle" && <button type="button" className="btn btn-primary feature-product-buy" onClick={createOrder}>Continue · ₹{product.amountRupees}</button>}
        </article>;
      })}
    </div>

    {stage === "awaiting_payment" && <div className="feature-checkout" aria-live="polite">
      <h3>Complete your payment</h3>
      {isMock ? <>
        <p>Sandbox mode — no real money moves. Simulate the payment result below.</p>
        <div className="feature-checkout-actions"><button type="button" className="btn btn-primary" onClick={() => confirmMock("paid")}>Simulate success</button><button type="button" className="btn btn-ghost" onClick={() => confirmMock("fail")}>Simulate failure</button></div>
      </> : isYoupi ? <>
        <p>Access starts only after SparkChat verifies the provider’s signed payment confirmation.</p>
        <button type="button" className="btn btn-primary" onClick={openYoupiCheckout} disabled={!youpiReady}>{youpiReady ? "Open YouPI checkout" : "Loading checkout…"}</button>
      </> : <p>A real payment provider is not configured for streamer feature purchases.</p>}
      {error && <p className="feature-store-error" role="alert">{error}</p>}
      <button type="button" className="feature-checkout-cancel" onClick={() => { setStage("idle"); setOrder(null); setError(""); }}>Cancel</button>
    </div>}
    {stage === "verifying" && <p className="feature-checkout" role="status">Waiting for verified payment confirmation…</p>}
    {stage === "success" && <div className="feature-checkout feature-checkout-success" role="status"><strong>Feature access is active.</strong><button type="button" onClick={() => { setStage("idle"); setOrder(null); }}>Done</button></div>}
    {stage === "failed" && <div className="feature-checkout" role="alert"><p>Payment failed or could not be verified.</p><button type="button" onClick={() => { setStage("idle"); setOrder(null); }}>Try again</button></div>}

    {recentOrders.length > 0 && <details className="feature-order-history"><summary>Recent feature purchases</summary><ul>{recentOrders.map((item, index) => <li key={`${item.productId}-${item.createdAt}-${index}`}><span>{products.find((product) => product.productId === item.productId)?.name || item.productId}</span><span>₹{item.amountRupees} · {item.status.toLowerCase()} · {new Date(item.createdAt).toLocaleDateString()}</span></li>)}</ul></details>}
  </section>;
}
