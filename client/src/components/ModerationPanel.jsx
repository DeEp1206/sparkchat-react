import { useState } from "react";
import "./ModerationPanel.css";

export default function ModerationPanel({ superChats, onDelete, onShow }) {
  const [showingId, setShowingId] = useState(null);
  const [actionError, setActionError] = useState("");
  const visible = superChats.filter((chat) => !chat.isDeleted);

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

  return (
    <section className="mod-panel card" aria-labelledby="mod-panel-title">
      <div className="mod-panel-heading">
        <div>
          <h2 id="mod-panel-title">Manage Super Chats</h2>
          <p>Delete a chat or show its alert on the overlay again.</p>
        </div>
        <span>{visible.length}</span>
      </div>
      {actionError && <p className="mod-error" role="alert">{actionError}</p>}
      {visible.length === 0 ? <p className="mod-empty">No Super Chats for this stream yet.</p> : (
        <ul className="mod-list">
          {visible.map((chat) => (
            <li key={chat.id} className="mod-row">
              <div className="mod-info">
                <p className="mod-name">
                  {chat.viewerName} · ₹{Number(chat.amountRupees).toLocaleString("en-IN")}
                  {chat.isDemo && <span className="mod-demo-badge">Demo</span>}
                </p>
                <p className="mod-username">@{chat.supporterUniqueId || "supporter"} · {new Date(chat.createdAt).toLocaleString()}</p>
              </div>
              <div className="mod-actions">
                <button type="button" onClick={() => onDelete(chat.id)} className="mod-delete">Delete</button>
                <button type="button" onClick={() => showAgain(chat.id)} className="mod-show" disabled={showingId === chat.id}>
                  {showingId === chat.id ? "Showing…" : "Show on overlay"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
