import { useState } from "react";
import { api } from "../api.js";
import "./DemoControls.css";

const AMOUNTS = [40, 100, 500, 700];

export default function DemoControls({ streamId }) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  async function fire(amount) {
    setBusy(amount);
    setError(null);
    const { ok, data } = await api.post(`/demo/${streamId}`, {
      amountRupees: amount,
      viewerName: "Demo Viewer",
      message: `यह ₹${amount} का डेमो सुपर चैट है!`,
    });
    if (!ok) setError(data?.error || "Could not send demo Super Chat");
    setBusy(null);
  }

  return (
    <div>
      <div className="demo-buttons">
        {AMOUNTS.map((amount) => (
          <button key={amount} onClick={() => fire(amount)} disabled={busy !== null} className="btn btn-ghost">
            {busy === amount ? "Sending…" : `Test ₹${amount}`}
          </button>
        ))}
      </div>
      {error && <p className="demo-error">{error}</p>}
      <p className="demo-hint">
        Demo Super Chats play the real animation without affecting payments or revenue. If Hindi reader is on, listen in the OBS overlay to test it.
      </p>
    </div>
  );
}
