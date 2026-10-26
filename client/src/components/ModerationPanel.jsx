import { useState } from "react";
import "./ModerationPanel.css";

export default function ModerationPanel({ superChats, onDelete, onShow }) {
  const [showingId, setShowingId] = useState(null);
  const [actionError, setActionError] = useState("");
  const visible = superChats.filter((s) => !s.isDeleted).slice(0, 25);

  async function showAgain(id) {
    setShowingId(id);
    setActionError("");
    try {
      await onShow(id);
    } catch (error) {
      setActionError(error.message || "Could not show this Super Chat.");
    } finally {
      setShowingId(null);
    }
  }

  if (visible.length === 0) {
    return <p className="mod-empty">No Super Chats yet.</p>;
  }

  return (
    <>
      {actionError && <p className="mod-error" role="alert">{actionError}</p>}
      <ul className="mod-list">
        {visible.map((s) => (
          <li key={s.id} className="mod-row">
            <div className="mod-info">
              <p className="mod-name">
                {s.viewerName} · ₹{s.amountRupees}
                {s.isDemo && <span className="mod-demo-badge">Demo</span>}
              </p>
              <p className="mod-username">{s.supporterUniqueId ? `@${s.supporterUniqueId}` : "Username unavailable"}</p>
              {s.message && <p className="mod-message">{s.message}</p>}
              <p className="mod-time">{new Date(s.createdAt).toLocaleTimeString()}</p>
            </div>
            <div className="mod-actions">
              <button type="button" onClick={() => onDelete(s.id)} className="mod-delete">Delete</button>
              <button type="button" onClick={() => showAgain(s.id)} className="mod-show" disabled={showingId === s.id}>
                {showingId === s.id ? "Showing…" : "Show"}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
