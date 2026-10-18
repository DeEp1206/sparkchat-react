import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api.js";
import "./SupporterHomePage.css";

export default function SupporterHomePage() {
  const navigate = useNavigate();
  const [supporter, setSupporter] = useState(null);
  const [creators, setCreators] = useState([]);
  const [loadingCreators, setLoadingCreators] = useState(true);
  const [creatorError, setCreatorError] = useState("");
  const [editingName, setEditingName] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");

  useEffect(() => {
    (async () => {
      const { ok, data } = await api.get("/supporters/me");
      if (ok) {
        setSupporter(data.supporter);
        setDisplayName(data.supporter.displayName);
      }
      const directory = await api.get("/supporters/creators");
      if (directory.ok) setCreators(directory.data.creators || []);
      else setCreatorError(directory.data?.error || "Could not load creators right now.");
      setLoadingCreators(false);
    })();
  }, [navigate]);

  async function logout() {
    await api.del("/supporters/session");
    setSupporter(null);
    setDisplayName("");
    navigate("/", { replace: true });
  }

  async function saveDisplayName(e) {
    e.preventDefault();
    setSavingName(true);
    setProfileMessage("");
    const { ok, data } = await api.patch("/supporters/me", { displayName });
    if (ok) {
      setSupporter(data.supporter);
      setDisplayName(data.supporter.displayName);
      setEditingName(false);
      setProfileMessage("Display name updated.");
    } else {
      setProfileMessage(data?.error || "Could not update display name.");
    }
    setSavingName(false);
  }

  const liveStreams = creators.flatMap((creator) => creator.streams
    .filter((stream) => stream.status === "LIVE")
    .map((stream) => ({ ...stream, creatorName: creator.displayName })));

  return <main className="supporter-home-page">
    <header className="supporter-home-header"><a href="/" className="supporter-auth-brand">SparkChat</a><nav className="supporter-home-nav"><a href="/streamer">Streamer? Click here to log in as a streamer</a>{supporter ? <button type="button" onClick={logout}>Log out</button> : <a href="/supporter/auth">Supporter log in</a>}</nav></header>
    <section className="supporter-home-hero">
      <span className="supporter-home-icon" aria-hidden="true">🌟</span>
      <p className="supporter-home-eyebrow">YOUR SUPPORTER PASS</p>
      <h1>Welcome, {supporter?.displayName || "supporter"}</h1>
      {supporter && <div className="supporter-home-id"><span>Unique supporter ID</span><strong>@{supporter.uniqueId}</strong></div>}
      {supporter && <form className="supporter-profile-form" onSubmit={saveDisplayName}>
        {editingName ? <><label htmlFor="supporter-display-name">Display name</label><input id="supporter-display-name" className="input" value={displayName} onChange={(event) => setDisplayName(event.target.value)} minLength={2} maxLength={40} required /><div className="supporter-profile-actions"><button className="btn btn-primary" type="submit" disabled={savingName}>{savingName ? "Saving…" : "Save name"}</button><button className="supporter-profile-cancel" type="button" onClick={() => { setDisplayName(supporter.displayName); setEditingName(false); setProfileMessage(""); }}>Cancel</button></div></>
          : <button className="supporter-edit-name" type="button" onClick={() => { setEditingName(true); setProfileMessage(""); }}>Edit display name</button>}
        {profileMessage && <small className="supporter-profile-message" role="status">{profileMessage}</small>}
      </form>}
      <p className="supporter-home-copy">{supporter ? "Your name and supporter ID follow you across a creator’s streams." : "Browse live streams and leaderboards without logging in. Sign in as a supporter when you’re ready to send support."}</p>
      <div className="supporter-live-now"><h2>Currently live</h2>{loadingCreators ? <p>Finding live streams…</p> : creatorError ? <p>{creatorError}</p> : liveStreams.length ? <div className="supporter-live-links">{liveStreams.map((stream) => <a href={`/watch/${encodeURIComponent(stream.slug)}`} key={stream.id}><span><i aria-hidden="true" />{stream.title}</span><small>{stream.creatorName} · Watch stream →</small></a>)}</div> : <p>Currently no stream is live.</p>}</div>
      <div className="supporter-home-highlights"><span>✨ Send stickers</span><span>👑 Climb monthly ranks</span><span>🎉 Support across streams</span></div>
    </section>
    <section className="supporter-creators-section">
      <div className="supporter-creators-heading"><div><p className="supporter-home-eyebrow">STREAM ARCHIVE</p><h2>Past live streams</h2></div><span>Each stream has its own monthly leaderboard</span></div>
      {loadingCreators ? <p className="supporter-directory-state">Loading creators…</p>
        : creatorError ? <p className="supporter-directory-state">{creatorError}</p>
        : creators.length === 0 ? <p className="supporter-directory-state">No creator streams yet. Check back soon.</p>
        : !creators.some((creator) => creator.streams.some((stream) => stream.status !== "LIVE")) ? <p className="supporter-directory-state">No past live streams yet.</p>
        : <div className="supporter-creator-grid">{creators.map((creator) => {
          const instagramUrl = creator.socialLinks.instagramHandle ? `https://www.instagram.com/${creator.socialLinks.instagramHandle.replace(/^@/, "")}/` : "";
          const pastStreams = creator.streams.filter((stream) => stream.status !== "LIVE");
          if (!pastStreams.length) return null;
          return <article className="supporter-creator-card" key={creator.id}>
            <header className="supporter-creator-card-header"><span className="supporter-creator-avatar">{creator.displayName.slice(0, 1).toUpperCase()}</span><div><h3>{creator.displayName}</h3><p>{creator.streams.length} {creator.streams.length === 1 ? "stream" : "streams"}</p></div></header>
            {(instagramUrl || creator.socialLinks.youtubeUrl || creator.socialLinks.discordUrl) && <nav className="supporter-creator-socials" aria-label={`${creator.displayName} social links`}>
              {instagramUrl && <a href={instagramUrl} target="_blank" rel="noreferrer">Instagram</a>}
              {creator.socialLinks.youtubeUrl && <a href={creator.socialLinks.youtubeUrl} target="_blank" rel="noreferrer">YouTube</a>}
              {creator.socialLinks.discordUrl && <a href={creator.socialLinks.discordUrl} target="_blank" rel="noreferrer">Discord</a>}
            </nav>}
            {pastStreams.map((stream) => <section className="supporter-past-stream" key={stream.id}>
              <a className="supporter-stream-link" href={`/watch/${encodeURIComponent(stream.slug)}`}><span>{stream.title}</span><small>Ended · View record →</small></a>
              <div className="supporter-creator-leaderboard"><div className="supporter-mini-heading"><h4>This stream’s monthly leaderboard</h4><span>{new Date(stream.month).toLocaleDateString(undefined, { month: "short", year: "numeric", timeZone: "UTC" })}</span></div>
                {stream.leaders.length ? <ol>{stream.leaders.slice(0, 5).map((leader, index) => <li key={leader.uniqueId || leader.viewerName}><span>{index < 3 ? `👑 #${index + 1}` : `#${index + 1}`}</span><strong>{leader.viewerName}<small>{leader.uniqueId ? `@${leader.uniqueId} · ` : ""}{leader.tips} {leader.tips === 1 ? "tip" : "tips"}</small></strong><b>₹{leader.amountRupees.toLocaleString("en-IN")}</b></li>)}</ol> : <p className="supporter-directory-state">No support this month.</p>}
              </div>
            </section>)}
          </article>;
        })}</div>}
    </section>
  </main>;
}
