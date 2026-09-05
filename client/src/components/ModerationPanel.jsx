import "./ModerationPanel.css";

export default function ModerationPanel({ superChats, onDelete }) {
  const visible = superChats.filter((s) => !s.isDeleted).slice(0, 25);

  if (visible.length === 0) {
    return <p className="mod-empty">No Super Chats yet.</p>;
  }

  return (
    <ul className="mod-list">
      {visible.map((s) => (
        <li key={s.id} className="mod-row">
          <div className="mod-info">
            <p className="mod-name">
              {s.viewerName} · ₹{s.amountRupees}
              {s.isDemo && <span className="mod-demo-badge">Demo</span>}
            </p>
            {s.message && <p className="mod-message">{s.message}</p>}
            <p className="mod-time">{new Date(s.createdAt).toLocaleTimeString()}</p>
          </div>
          <button onClick={() => onDelete(s.id)} className="mod-delete">
            Delete
          </button>
        </li>
      ))}
    </ul>
  );
}
