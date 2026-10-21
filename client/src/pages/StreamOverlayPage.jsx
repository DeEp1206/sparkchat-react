import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { api } from "../api.js";
import { useStreamSocket } from "../hooks/useStreamSocket.js";
import SuperChatCard from "../components/SuperChatCard.jsx";
import "./StreamOverlayPage.css";

export default function StreamOverlayPage() {
  const { slug } = useParams();
  const [stream, setStream] = useState(null);
  const { themeId, superChats, expireLocally } = useStreamSocket(stream?.id || "");

  useEffect(() => {
    let cancelled = false;
    setStream(null);
    api.get(`/streams/public/${slug}`).then(({ ok, data }) => {
      if (!cancelled && ok) setStream(data.stream);
    });
    return () => { cancelled = true; };
  }, [slug]);

  useEffect(() => {
    const previousBodyBackground = document.body.style.background;
    document.body.style.background = "transparent";
    return () => { document.body.style.background = previousBodyBackground; };
  }, []);

  return (
    <main className="stream-overlay" aria-label="Live stream overlay">
      {superChats.map((superChat) => (
        <SuperChatCard
          key={superChat.id}
          superChat={superChat}
          themeId={themeId || stream?.activeThemeId || "neon"}
          onExpire={expireLocally}
        />
      ))}
    </main>
  );
}
