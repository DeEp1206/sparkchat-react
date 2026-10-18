import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api.js";
import "./SupporterHomePage.css";

export default function SupporterHomePage() {
  const navigate = useNavigate();
  const [supporter, setSupporter] = useState(null);
  const [slug, setSlug] = useState("");
  const [creators, setCreators] = useState([]);
  const [loadingCreators, setLoadingCreators] = useState(true);
  const [creatorError, setCreatorError] = useState("");

  useEffect(() => {
    (async () => {
      const { ok, data } = await api.get("/supporters/me");
      if (!ok) {
        navigate("/supporter/auth?returnTo=%2Fsupporter%2Fhome", { replace: true });
        return;
      }
      setSupporter(data.supporter);
      const directory = await api.get("/supporters/creators");
      if (directory.ok) setCreators(directory.data.creators || []);
      else setCreatorError(directory.data?.error || "Could not load creators right now.");
      setLoadingCreators(false);
    })();
  }, [navigate]);

  async function logout() {
    await api.del("/supporters/session");
    navigate("/supporter/auth", { replace: true });
  }

  function openStream(e) {
    e.preventDefault();
    const safeSlug = slug.trim().replace(/^\/+|\/+$/g, "");
    if (safeSlug) navigate(`/watch/${encodeURIComponent(safeSlug)}`);
  }

  return <main className="supporter-home-page">
    <header className="supporter-home-header"><a href="/" className="supporter-auth-brand">SparkChat</a>{supporter && <button type="button" onClick={logout}>Log out</button>}</header>
    <section className="supporter-home-hero">
      <span className="supporter-home-icon" aria-hidden="true">🌟</span>
      <p className="supporter-home-eyebrow">YOUR SUPPORTER PASS</p>
      <h1>Welcome, {supporter?.displayName || "supporter"}</h1>
      {supporter && <div className="supporter-home-id"><span>Unique supporter ID</span><strong>@{supporter.uniqueId}</strong></div>}
      <p className="supporter-home-copy">Your name and supporter ID follow you across a creator’s streams, so your monthly support is counted together.</p>
      <form className="supporter-home-stream-form" onSubmit={openStream}><input className="input" value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="Enter a creator stream slug" aria-label="Creator stream slug" /><button className="btn btn-primary" type="submit">Open stream</button></form>
      <div className="supporter-home-highlights"><span>✨ Send stickers</span><span>👑 Climb monthly ranks</span><span>🎉 Support across streams</span></div>
    </section>
    <section className="supporter-creators-section">
      <div className="supporter-creators-heading"><div><p className="supporter-home-eyebrow">DISCOVER THE COMMUNITY</p><h2>Creators and monthly leaders</h2></div><span>Support is combined across each creator’s streams</span></div>
      {loadingCreators ? <p className="supporter-directory-state">Loading creators…</p>
        : creatorError ? <p className="supporter-directory-state">{creatorError}</p>
        : creators.length === 0 ? <p className="supporter-directory-state">No creator streams yet. Check back soon.</p>
        : <div className="supporter-creator-grid">{creators.map((creator) => {
          const instagramUrl = creator.socialLinks.instagramHandle ? `https://www.instagram.com/${creator.socialLinks.instagramHandle.replace(/^@/, "")}/` : "";
          return <article className="supporter-creator-card" key={creator.id}>
            <header className="supporter-creator-card-header"><span className="supporter-creator-avatar">{creator.displayName.slice(0, 1).toUpperCase()}</span><div><h3>{creator.displayName}</h3><p>{creator.streams.length} {creator.streams.length === 1 ? "stream" : "streams"}</p></div></header>
            {(instagramUrl || creator.socialLinks.youtubeUrl || creator.socialLinks.discordUrl) && <nav className="supporter-creator-socials" aria-label={`${creator.displayName} social links`}>
              {instagramUrl && <a href={instagramUrl} target="_blank" rel="noreferrer">Instagram</a>}
              {creator.socialLinks.youtubeUrl && <a href={creator.socialLinks.youtubeUrl} target="_blank" rel="noreferrer">YouTube</a>}
              {creator.socialLinks.discordUrl && <a href={creator.socialLinks.discordUrl} target="_blank" rel="noreferrer">Discord</a>}
            </nav>}
            <div className="supporter-creator-streams"><h4>Streams</h4>{creator.streams.map((stream) => <a className="supporter-stream-link" href={`/watch/${encodeURIComponent(stream.slug)}`} key={stream.id}><span>{stream.title}</span><small>{stream.status === "LIVE" ? "🔴 Live" : "Ended"} · Open stream →</small></a>)}</div>
            <div className="supporter-creator-leaderboard"><div className="supporter-mini-heading"><h4>Monthly leaderboard</h4><span>{new Date(creator.month).toLocaleDateString(undefined, { month: "short", year: "numeric", timeZone: "UTC" })}</span></div>
              {creator.leaders.length ? <ol>{creator.leaders.slice(0, 5).map((leader, index) => <li key={leader.uniqueId || leader.viewerName}><span>{index < 3 ? `👑 #${index + 1}` : `#${index + 1}`}</span><strong>{leader.viewerName}<small>{leader.uniqueId ? `@${leader.uniqueId} · ` : ""}{leader.tips} {leader.tips === 1 ? "tip" : "tips"}</small></strong><b>₹{leader.amountRupees.toLocaleString("en-IN")}</b></li>)}</ol> : <p className="supporter-directory-state">No support this month yet.</p>}
            </div>
          </article>;
        })}</div>}
    </section>
  </main>;
}
