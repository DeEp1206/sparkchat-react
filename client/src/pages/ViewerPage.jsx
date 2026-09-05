import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { api } from "../api.js";
import { useStreamSocket } from "../hooks/useStreamSocket.js";
import { getTheme } from "../themeEngine/themes.js";
import SuperChatCard from "../components/SuperChatCard.jsx";
import PaymentModal from "../components/PaymentModal.jsx";
import "./ViewerPage.css";

export default function ViewerPage() {
  const { slug } = useParams();
  const [streamId, setStreamId] = useState(null);
  const [title, setTitle] = useState("");
  const [tiers, setTiers] = useState([]);
  const [maxMessageLength, setMaxMessageLength] = useState(200);
  const [notFound, setNotFound] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    (async () => {
      const { ok, data } = await api.get(`/streams/public/${slug}`);
      if (!ok) {
        setNotFound(true);
        return;
      }
      setStreamId(data.stream.id);
      setTitle(data.stream.title);

      const tierRes = await api.get(`/streams/public/${slug}/tiers`);
      if (tierRes.ok) {
        setTiers(tierRes.data.tiers);
        setMaxMessageLength(tierRes.data.settings.maxMessageLength);
      }
    })();
  }, [slug]);

  // Only join the socket room once we know the real stream id — the
  // viewer page never has, and never needs, any control over theme,
  // colors, durations, or streamer settings; it only ever receives them.
  const { themeId, status, superChats, expireLocally, connected } = useStreamSocket(streamId || "");

  if (notFound) {
    return (
      <main className="viewer-notfound">
        <p>This stream doesn't exist or is no longer available.</p>
      </main>
    );
  }

  const theme = getTheme(themeId || "neon");

  return (
    <main className="viewer-page" style={{ background: theme.palette.bg, fontFamily: theme.bodyFont, color: theme.palette.text }}>
      <header className="viewer-header">
        <div>
          <h1 className="viewer-title" style={{ fontFamily: theme.displayFont }}>
            {title || "SparkChat"}
          </h1>
          <p className="viewer-status" style={{ color: theme.palette.subtext }}>
            {status === "ENDED" ? "Stream ended" : connected ? "🔴 Live" : "Connecting…"}
          </p>
        </div>
      </header>

      <section className="viewer-feed">
        {superChats.map((sc) => (
          <SuperChatCard key={sc.id} superChat={sc} themeId={themeId || "neon"} onExpire={expireLocally} />
        ))}
      </section>

      <div className="viewer-cta-bar">
        <button onClick={() => setModalOpen(true)} disabled={status === "ENDED"} className="viewer-cta" style={{ background: theme.palette.glow, color: "#0a0a0a" }}>
          {status === "ENDED" ? "Stream has ended" : "Send a Super Chat"}
        </button>
      </div>

      {modalOpen && streamId && (
        <PaymentModal slug={slug} tiers={tiers} maxMessageLength={maxMessageLength} onClose={() => setModalOpen(false)} />
      )}
    </main>
  );
}
