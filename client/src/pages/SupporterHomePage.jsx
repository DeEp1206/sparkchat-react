import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api.js";
import BrandLogo from "../components/BrandLogo.jsx";
import "./SupporterHomePage.css";

export default function SupporterHomePage({ view = "directory" }) {
  const navigate = useNavigate();
  const [supporter, setSupporter] = useState(null);
  const [supporterStats, setSupporterStats] = useState(null);
  const [loadingSupporterStats, setLoadingSupporterStats] = useState(false);
  const [checkingSupporter, setCheckingSupporter] = useState(true);
  const [creators, setCreators] = useState([]);
  const [loadingCreators, setLoadingCreators] = useState(true);
  const [creatorError, setCreatorError] = useState("");
  const [creatorSearch, setCreatorSearch] = useState("");
  const [hasSearchedCreators, setHasSearchedCreators] = useState(false);
  const [recentCreatorIds, setRecentCreatorIds] = useState(() => {
    try { return JSON.parse(localStorage.getItem("superhype-recent-creators") || "[]").slice(0, 2); }
    catch { return []; }
  });
  const [editingName, setEditingName] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const session = await api.get("/supporters/me");
        if (!active) return;
        if (session.ok) {
          setSupporter(session.data.supporter);
          setDisplayName(session.data.supporter.displayName);
          setLoadingSupporterStats(true);
          const statsResponse = await api.get("/supporters/me/stats");
          if (active && statsResponse.ok) setSupporterStats(statsResponse.data.stats);
          if (active) setLoadingSupporterStats(false);
        } else if (view === "dashboard") {
          navigate("/supporter/auth", { replace: true });
        }
        if (active) setCheckingSupporter(false);

        if (view === "directory") {
          const directory = await api.get("/supporters/creators");
          if (!active) return;
          if (directory.ok) setCreators(directory.data.creators || []);
          else setCreatorError(directory.data?.error || "Could not load creators right now.");
          setLoadingCreators(false);
        }
      } catch {
        if (!active) return;
        setCheckingSupporter(false);
        setLoadingSupporterStats(false);
        setCreatorError("Could not load SuperHype right now. Check your connection and refresh.");
        setLoadingCreators(false);
      }
    })();
    return () => { active = false; };
  }, [navigate, view]);

  async function logout() {
    await api.del("/supporters/session");
    setSupporter(null);
    setSupporterStats(null);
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

  async function searchCreators(event) {
    event.preventDefault();
    if (!creatorSearch.trim()) {
      setHasSearchedCreators(false);
      return;
    }
    setHasSearchedCreators(true);
    setLoadingCreators(true);
    setCreatorError("");
    try {
      const directory = await api.get("/supporters/creators");
      if (directory.ok) {
        const latestCreators = directory.data.creators || [];
        setCreators(latestCreators);
        const term = creatorSearch.trim().toLocaleLowerCase();
        const matches = latestCreators.filter((creator) => `${creator.uniqueName}`.toLocaleLowerCase().includes(term));
        if (matches.length) {
          const updatedRecent = [...new Set([...matches.map((creator) => creator.uniqueName), ...recentCreatorIds])].slice(0, 2);
          setRecentCreatorIds(updatedRecent);
          localStorage.setItem("superhype-recent-creators", JSON.stringify(updatedRecent));
        }
      } else setCreatorError(directory.data?.error || "Could not refresh the streamer list. Try again.");
    } catch {
      setCreatorError("Could not refresh streamers right now. Check your connection and try again.");
    } finally {
      setLoadingCreators(false);
    }
  }

  function rememberCreator(uniqueName) {
    const updatedRecent = [uniqueName, ...recentCreatorIds.filter((id) => id !== uniqueName)].slice(0, 2);
    setRecentCreatorIds(updatedRecent);
    localStorage.setItem("superhype-recent-creators", JSON.stringify(updatedRecent));
  }

  const searchTerm = creatorSearch.trim().toLocaleLowerCase();
  const filteredCreators = creators.filter((creator) => `${creator.uniqueName}`.toLocaleLowerCase().includes(searchTerm));
  const recentCreators = recentCreatorIds.map((id) => creators.find((creator) => creator.uniqueName === id)).filter(Boolean);
  if (view === "dashboard" && checkingSupporter) return <main className="supporter-home-page"><p className="creator-profile-state">Loading your supporter home…</p></main>;

  return <main className="supporter-home-page">
    <div className="supporter-home-atmosphere" aria-hidden="true"><i /><i /><i /><i /><i /></div>
    <header className="supporter-home-header"><a href="/" className="supporter-auth-brand"><BrandLogo /></a><nav className="supporter-home-nav">{supporter ? <a href="#streamer-finder-title">Search streamers</a> : <a href="/streamer">Streamer? Click here to log in as a streamer</a>}{supporter ? <button type="button" onClick={logout}>Log out</button> : <a href="/supporter/auth">Supporter log in</a>}</nav></header>
    <section className="supporter-home-hero">
      <span className="supporter-home-icon"><BrandLogo markOnly /></span>
      <p className="supporter-home-eyebrow">YOUR SUPPORTER PASS</p>
      <h1>Welcome, {supporter?.displayName || "supporter"}</h1>
      {supporter && <div className="supporter-home-id"><span>Unique supporter ID</span><strong>@{supporter.uniqueId}</strong></div>}
      {supporter && <form className="supporter-profile-form" onSubmit={saveDisplayName}>
        {editingName ? <><label htmlFor="supporter-display-name">Display name</label><input id="supporter-display-name" className="input" value={displayName} onChange={(event) => setDisplayName(event.target.value)} minLength={2} maxLength={40} required /><div className="supporter-profile-actions"><button className="btn btn-primary" type="submit" disabled={savingName}>{savingName ? "Saving…" : "Save name"}</button><button className="supporter-profile-cancel" type="button" onClick={() => { setDisplayName(supporter.displayName); setEditingName(false); setProfileMessage(""); }}>Cancel</button></div></>
          : <button className="supporter-edit-name" type="button" onClick={() => { setEditingName(true); setProfileMessage(""); }}>Edit display name</button>}
        {profileMessage && <small className="supporter-profile-message" role="status">{profileMessage}</small>}
      </form>}
      <p className="supporter-home-copy">{supporter ? "Your name and supporter ID follow you across a creator’s streams." : "Browse live streams and leaderboards without logging in. Sign in as a supporter when you’re ready to send support."}</p>
      {view === "directory" && <>
      <section className="streamer-finder" aria-labelledby="streamer-finder-title">
        <p className="supporter-home-eyebrow">DISCOVER CREATORS</p>
        <h2 id="streamer-finder-title">Find your streamer</h2>
        <p>Search by the streamer’s unique ID to find the right creator, even when names are alike.</p>
        <form className="streamer-search-form" onSubmit={searchCreators}>
          <label className="sr-only" htmlFor="supporter-stream-search">Unique streamer ID</label>
          <input id="supporter-stream-search" className="input" type="search" value={creatorSearch} onChange={(event) => setCreatorSearch(event.target.value)} placeholder="Search unique streamer ID (e.g. gamer_rahul)" required />
          <button className="btn btn-primary" type="submit" disabled={loadingCreators}>{loadingCreators ? "Searching…" : "Search"}</button>
        </form>
        {loadingCreators ? <p role="status">Loading streamers…</p> : creatorError ? <p role="status">{creatorError}</p> : <>
          {hasSearchedCreators ? filteredCreators.length === 0 ? <p role="status">No streamer found. Check the ID and try again.</p> : <div className="streamer-search-results" aria-live="polite">{filteredCreators.map((creator) => {
            const liveCount = creator.streams.filter((stream) => stream.status === "LIVE").length;
            return <a className="streamer-search-result" key={creator.id} href={`/creator/${encodeURIComponent(creator.uniqueName)}`} onClick={() => rememberCreator(creator.uniqueName)}>
              <span className="supporter-creator-avatar">{creator.displayName.slice(0, 1).toUpperCase()}</span>
              <span className="streamer-search-result-info"><strong>{creator.displayName} <span className={`verified-badge${creator.verified ? "" : " is-unverified"}`}>{creator.verified ? "✓ Verified" : "Not verified"}</span></strong><small>@{creator.uniqueName} · {liveCount ? `${liveCount} live ${liveCount === 1 ? "stream" : "streams"}` : `${creator.streams.length} past ${creator.streams.length === 1 ? "stream" : "streams"}`}</small></span>
              <span className="streamer-search-result-action">View streamer <span aria-hidden="true">→</span></span>
            </a>;
          })}</div> : recentCreators.length ? <>
            <p className="streamer-search-recent-title">Recently viewed streamers</p>
            <div className="streamer-search-results" aria-live="polite">{recentCreators.map((creator) => {
              const liveCount = creator.streams.filter((stream) => stream.status === "LIVE").length;
              return <a className="streamer-search-result" key={creator.id} href={`/creator/${encodeURIComponent(creator.uniqueName)}`} onClick={() => rememberCreator(creator.uniqueName)}>
                <span className="supporter-creator-avatar">{creator.displayName.slice(0, 1).toUpperCase()}</span>
                <span className="streamer-search-result-info"><strong>{creator.displayName} <span className={`verified-badge${creator.verified ? "" : " is-unverified"}`}>{creator.verified ? "✓ Verified" : "Not verified"}</span></strong><small>@{creator.uniqueName} · {liveCount ? `${liveCount} live ${liveCount === 1 ? "stream" : "streams"}` : `${creator.streams.length} past ${creator.streams.length === 1 ? "stream" : "streams"}`}</small></span>
                <span className="streamer-search-result-action">View streamer <span aria-hidden="true">→</span></span>
              </a>;
            })}</div>
          </> : <p className="streamer-search-hint">Search by a streamer ID to find their page. Your last two viewed streamers will appear here.</p>}
        </>}
      </section>
      </>}
      {view === "dashboard" && supporter && <section className="supporter-personal-dashboard" aria-labelledby="supporter-personal-title">
        <p className="supporter-home-eyebrow">YOUR SUPPORT HISTORY</p>
        <h2 id="supporter-personal-title">Your support at a glance</h2>
        {supporterStats?.month && <p className="supporter-personal-month">Monthly totals · {new Date(supporterStats.month).toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" })}</p>}
        {loadingSupporterStats ? <p role="status">Loading your support history…</p> : supporterStats ? <>
          <div className="supporter-personal-stats">
            <article><strong>₹{supporterStats.thisMonthSpentRupees.toLocaleString("en-IN")}</strong><span>Spent this month</span></article>
            <article><strong>{supporterStats.thisMonthSuperChats.toLocaleString("en-IN")}</strong><span>Super Chats this month</span></article>
            <article><strong>{supporterStats.streamersSupported.toLocaleString("en-IN")}</strong><span>Streamers supported</span></article>
            <article><strong>₹{supporterStats.totalSpentRupees.toLocaleString("en-IN")}</strong><span>Spent all time</span></article>
            <article><strong>{supporterStats.superChatsSent.toLocaleString("en-IN")}</strong><span>Super Chats all time</span></article>
          </div>
          {supporterStats.topStreamer ? <div className="supporter-top-streamer"><span>Your top-supported streamer</span><a href={`/creator/${encodeURIComponent(supporterStats.topStreamer.streamerId)}`}><strong>{supporterStats.topStreamer.displayName}</strong></a><b>₹{supporterStats.topStreamer.amountRupees.toLocaleString("en-IN")} from {supporterStats.topStreamer.superChats.toLocaleString("en-IN")} Super Chats</b></div> : <p className="supporter-personal-empty">Your support history will appear here after your first successful Super Chat.</p>}
          {supporterStats.streamBreakdown.length > 0 && <div className="supporter-personal-breakdown"><h3>Streams you supported</h3><ol className="supporter-stream-history-list">{supporterStats.streamBreakdown.map((item) => <li key={item.streamId}><a className="supporter-stream-history-link" href={`/watch/${encodeURIComponent(item.slug)}`}><span><strong>{item.title}</strong><small>{item.streamerName} · {new Date(item.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })} · {item.superChats} {item.superChats === 1 ? "Super Chat" : "Super Chats"}</small></span><span className="supporter-stream-history-total"><strong>₹{item.amountRupees.toLocaleString("en-IN")}</strong><small>{item.status === "LIVE" ? "Watch stream →" : "View stream →"}</small></span></a></li>)}</ol></div>}
        </> : <p className="supporter-personal-empty">We couldn’t load your support history. Refresh this page to try again.</p>}
      </section>}
    </section>
    {view === "directory" && supporter && <section className="supporter-personal-dashboard supporter-home-personal-dashboard" aria-labelledby="supporter-personal-title-home">
      <p className="supporter-home-eyebrow">YOUR SUPPORT</p>
      <h2 id="supporter-personal-title-home">Your support at a glance</h2>
      {supporterStats?.month && <p className="supporter-personal-month">Monthly totals · {new Date(supporterStats.month).toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" })}</p>}
      {loadingSupporterStats ? <p role="status">Loading your support history…</p> : supporterStats ? <>
        <div className="supporter-personal-stats">
          <article><strong>₹{supporterStats.thisMonthSpentRupees.toLocaleString("en-IN")}</strong><span>Spent this month</span></article>
          <article><strong>{supporterStats.thisMonthSuperChats.toLocaleString("en-IN")}</strong><span>Super Chats this month</span></article>
          <article><strong>{supporterStats.streamersSupported.toLocaleString("en-IN")}</strong><span>Streamers supported</span></article>
          <article><strong>₹{supporterStats.totalSpentRupees.toLocaleString("en-IN")}</strong><span>Spent all time</span></article>
          <article><strong>{supporterStats.superChatsSent.toLocaleString("en-IN")}</strong><span>Super Chats all time</span></article>
        </div>
        {supporterStats.topStreamer ? <div className="supporter-top-streamer"><span>Your top-supported streamer</span><a href={`/creator/${encodeURIComponent(supporterStats.topStreamer.streamerId)}`}><strong>{supporterStats.topStreamer.displayName}</strong></a><b>₹{supporterStats.topStreamer.amountRupees.toLocaleString("en-IN")} from {supporterStats.topStreamer.superChats.toLocaleString("en-IN")} Super Chats</b></div> : <p className="supporter-personal-empty">Your support history will appear here after your first successful Super Chat.</p>}
        {supporterStats.streamerBreakdown.length > 0 && <div className="supporter-personal-breakdown"><h3>Your support by streamer</h3><ol>{supporterStats.streamerBreakdown.map((item) => <li key={item.streamerId}><span><a href={`/creator/${encodeURIComponent(item.streamerId)}`}>{item.displayName}</a><small>{item.superChats} {item.superChats === 1 ? "Super Chat" : "Super Chats"}</small></span><strong>₹{item.amountRupees.toLocaleString("en-IN")}</strong></li>)}</ol></div>}
        {supporterStats.streamBreakdown.some((item) => item.status !== "LIVE") && <div className="supporter-personal-breakdown"><h3>Past streams you supported</h3><ol className="supporter-stream-history-list">{supporterStats.streamBreakdown.filter((item) => item.status !== "LIVE").map((item) => <li key={item.streamId}><a className="supporter-stream-history-link" href={`/watch/${encodeURIComponent(item.slug)}`}><span><strong>{item.title}</strong><small>{item.streamerName} · {new Date(item.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })} · {item.superChats} {item.superChats === 1 ? "Super Chat" : "Super Chats"}</small></span><span className="supporter-stream-history-total"><strong>₹{item.amountRupees.toLocaleString("en-IN")}</strong><small>View stream →</small></span></a></li>)}</ol></div>}
      </> : <p className="supporter-personal-empty">We couldn’t load your support history. Refresh this page to try again.</p>}
    </section>}
  </main>;
}

