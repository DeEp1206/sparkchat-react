import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../api.js";
import { useStreamSocket } from "../hooks/useStreamSocket.js";
import { getTheme } from "../themeEngine/themes.js";
import PaymentModal from "../components/PaymentModal.jsx";
import "./ViewerPage.css";

export default function ViewerPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [streamId, setStreamId] = useState(null);
  const [title, setTitle] = useState("");
  const [socialLinks, setSocialLinks] = useState({ instagramHandle: "", youtubeUrl: "", discordUrl: "" });
  const [supporter, setSupporter] = useState(null);
  const [tiers, setTiers] = useState([]);
  const [maxMessageLength, setMaxMessageLength] = useState(200);
  const [soundTips, setSoundTips] = useState([]);
  const [superStickers, setSuperStickers] = useState([]);
  const [leaders, setLeaders] = useState([]);
  const [showAllLeaders, setShowAllLeaders] = useState(false);
  const [leaderboardMonth, setLeaderboardMonth] = useState("");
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
      setSocialLinks(data.stream.socialLinks || {});

      const tierRes = await api.get(`/streams/public/${slug}/tiers`);
      if (tierRes.ok) {
        setTiers(tierRes.data.tiers);
        setMaxMessageLength(tierRes.data.settings.maxMessageLength);
        setSoundTips(tierRes.data.soundTips || []);
        setSuperStickers(tierRes.data.superStickers || []);
      }
      const leaderboardRes = await api.get(`/streams/public/${slug}/leaderboard/monthly`);
      if (leaderboardRes.ok) { setLeaders(leaderboardRes.data.leaders); setLeaderboardMonth(leaderboardRes.data.month); }
    })();
    api.get("/supporters/me").then(({ ok, data }) => { if (ok) setSupporter(data.supporter); });
  }, [slug]);

  useEffect(() => {
    const refreshLeaderboard = async () => {
      const { ok, data } = await api.get(`/streams/public/${slug}/leaderboard/monthly`);
      if (ok) { setLeaders(data.leaders); setLeaderboardMonth(data.month); }
    };
    const timer = setInterval(refreshLeaderboard, 30000);
    return () => clearInterval(timer);
  }, [slug]);

  // Only join the socket room once we know the real stream id — the
  // viewer page never has, and never needs, any control over theme,
  // colors, durations, or streamer settings; it only ever receives them.
  const { themeId, status, connected } = useStreamSocket(streamId || "");

  if (notFound) {
    return (
      <main className="viewer-notfound">
        <p>This stream doesn't exist or is no longer available.</p>
      </main>
    );
  }

  const theme = getTheme(themeId || "neon");
  const instagramUrl = socialLinks.instagramHandle
    ? `https://www.instagram.com/${socialLinks.instagramHandle.replace(/^@/, "")}/`
    : "";

  async function openSupport() {
    if (!supporter) {
      navigate(`/supporter/auth?returnTo=${encodeURIComponent(`/watch/${slug}`)}`);
      return;
    }
    setModalOpen(true);
  }

  async function logoutSupporter() {
    await api.del("/supporters/session");
    setSupporter(null);
  }

  return (
    <main className="viewer-page" style={{ background: theme.palette.bg, fontFamily: theme.bodyFont, color: theme.palette.text }}>
      <header className="viewer-header">
        <div className="viewer-creator">
          <div className="viewer-avatar" aria-hidden="true">{(title.trim()[0] || "S").toUpperCase()}</div>
          <h1 className="viewer-title" style={{ fontFamily: theme.displayFont }}>
            {title || "SparkChat"}
          </h1>
          <p className="viewer-status" style={{ color: theme.palette.subtext }}>
            {status === "ENDED" ? "Stream ended" : connected ? "🔴 Live" : "Connecting…"}
          </p>
          {(instagramUrl || socialLinks.youtubeUrl || socialLinks.discordUrl) && <nav className="viewer-social-links" aria-label="Streamer social links">
            {instagramUrl && <a href={instagramUrl} target="_blank" rel="noreferrer">Instagram</a>}
            {socialLinks.youtubeUrl && <a href={socialLinks.youtubeUrl} target="_blank" rel="noreferrer">YouTube</a>}
            {socialLinks.discordUrl && <a href={socialLinks.discordUrl} target="_blank" rel="noreferrer">Discord</a>}
          </nav>}
          {supporter && <div className="viewer-supporter-account"><span>{supporter.displayName} <small>@{supporter.uniqueId}</small></span><button type="button" onClick={logoutSupporter}>Log out</button></div>}
        </div>
      </header>

      <section className="viewer-leaderboard" aria-label="Monthly supporter leaderboard">
        <div className="leaderboard-heading"><h2>Supporter leaderboard</h2><span>{leaderboardMonth ? new Date(leaderboardMonth).toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" }) : "This month"}</span></div>
        {leaders.length ? (
          <>
            <div className={showAllLeaders ? "leaderboard-list is-expanded" : "leaderboard-list"}>
              <ol>{(showAllLeaders ? leaders : leaders.slice(0, 5)).map((leader, index) => <li key={leader.uniqueId || leader.viewerName}><span className={`leaderboard-rank${index < 3 ? ` rank-${index + 1}` : ""}`}>{index < 3 ? `👑 #${index + 1}` : `#${index + 1}`}</span><span className="leaderboard-name">{leader.viewerName}<small>{leader.uniqueId ? `@${leader.uniqueId} · ` : ""}{leader.tips} {leader.tips === 1 ? "tip" : "tips"}</small></span><strong>₹{leader.amountRupees.toLocaleString("en-IN")}</strong></li>)}</ol>
            </div>
            {leaders.length > 5 && <button className="leaderboard-toggle" type="button" aria-label={showAllLeaders ? "Show fewer supporters" : "Show more supporters"} title={showAllLeaders ? "Show fewer supporters" : "Show more supporters"} aria-expanded={showAllLeaders} onClick={() => setShowAllLeaders((expanded) => !expanded)}><svg viewBox="0 0 20 20" aria-hidden="true"><path d={showAllLeaders ? "m5 12 5-5 5 5" : "m5 8 5 5 5-5"} /></svg></button>}
          </>
        ) : <p className="leaderboard-empty">Be the first supporter this month.</p>}
      </section>

      <div className="viewer-cta-bar">
        <button onClick={openSupport} disabled={status !== "LIVE"} className="viewer-cta" style={{ background: theme.palette.glow, color: "#0a0a0a" }}>
          {status === "ENDED" ? "Stream has ended" : status !== "LIVE" ? "Connecting to stream…" : supporter ? "Support this creator" : "Log in to support"}
        </button>
      </div>

      {modalOpen && streamId && (
        <PaymentModal slug={slug} tiers={tiers} soundTips={soundTips} superStickers={superStickers} maxMessageLength={maxMessageLength} supporter={supporter} onClose={() => setModalOpen(false)} />
      )}
    </main>
  );
}
