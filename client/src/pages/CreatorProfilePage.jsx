import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api.js";
import BrandLogo from "../components/BrandLogo.jsx";
import "./CreatorProfilePage.css";

export default function CreatorProfilePage() {
  const { creatorId } = useParams();
  const [creator, setCreator] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showAllLeaders, setShowAllLeaders] = useState(false);
  const [showAllPastStreams, setShowAllPastStreams] = useState(false);

  useEffect(() => {
    let active = true;
    api.get(`/supporters/creators/${encodeURIComponent(creatorId)}`)
      .then(({ ok, data }) => {
        if (!active) return;
        if (ok) setCreator(data.creator);
        else setError(data?.error || "This streamer could not be found.");
      })
      .catch(() => { if (active) setError("Could not load this streamer right now."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [creatorId]);

  const liveStreams = creator?.streams.filter((stream) => stream.status === "LIVE") || [];
  const pastStreams = creator?.streams.filter((stream) => stream.status !== "LIVE") || [];
  const leaders = creator?.monthlyLeaderboard?.leaders || [];
  const visibleLeaders = leaders.slice(0, 3);
  const visiblePastStreams = showAllPastStreams ? pastStreams : pastStreams.slice(0, 6);
  const monthLabel = creator?.monthlyLeaderboard?.month
    ? new Date(creator.monthlyLeaderboard.month).toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" })
    : "This month";

  return <main className="creator-profile-page">
    <header className="supporter-home-header"><Link to="/" className="supporter-auth-brand"><BrandLogo /></Link><nav className="supporter-home-nav"><Link to="/">Find streamers</Link><Link to="/streamer">Streamer login</Link></nav></header>
    {loading ? <p className="creator-profile-state">Loading streamer page…</p> : error ? <section className="creator-profile-state"><h1>Streamer not found</h1><p>{error}</p><Link className="btn btn-primary" to="/">Back to streamer search</Link></section> : <>
      <section className="creator-profile-hero">
        <div className={`creator-profile-avatar-wrap${creator.verified ? " is-verified" : " is-not-verified"}`}>
          <span className="creator-profile-avatar">{creator.displayName.slice(0, 1).toUpperCase()}</span>
          <span className="creator-profile-verified" aria-label={creator.verified ? "Verified streamer" : "Not verified streamer"}>{creator.verified ? "Verified" : "Not verified"}</span>
        </div>
        <p className="supporter-home-eyebrow">STREAMER PAGE</p>
        <h1>{creator.displayName}</h1>
        <p className="creator-profile-unique-name">Streamer ID: @{creator.uniqueName || creatorId}</p>
        <p>See what’s live, browse past streams, and check this month’s supporter leaderboard.</p>
        <div className="creator-profile-community-inline" aria-labelledby="creator-community-title">
          <p className="supporter-home-eyebrow">JOIN THE COMMUNITY</p>
          <h2 id="creator-community-title">Join us</h2>
          <div className="creator-profile-community-links">
            {creator.socialLinks.youtubeUrl && <a className="community-link youtube" href={creator.socialLinks.youtubeUrl} target="_blank" rel="noreferrer"><CommunityIcon platform="youtube" /><span>YouTube</span></a>}
            {creator.socialLinks.instagramHandle && <a className="community-link instagram" href={`https://www.instagram.com/${creator.socialLinks.instagramHandle.replace(/^@/, "")}/`} target="_blank" rel="noreferrer"><CommunityIcon platform="instagram" /><span>Instagram</span></a>}
            {creator.socialLinks.discordUrl && <a className="community-link discord" href={creator.socialLinks.discordUrl} target="_blank" rel="noreferrer"><CommunityIcon platform="discord" /><span>Discord</span></a>}
            {!creator.socialLinks.youtubeUrl && !creator.socialLinks.instagramHandle && !creator.socialLinks.discordUrl && <span>Community links haven’t been added yet.</span>}
          </div>
        </div>
      </section>
      <section className="creator-profile-streams" aria-labelledby="creator-live-title">
        <div className="creator-profile-section-heading"><div><p className="supporter-home-eyebrow">ON AIR</p><h2 id="creator-live-title">Currently live</h2></div></div>
        {liveStreams.length ? <div className="creator-profile-stream-grid">{liveStreams.map((stream) => <StreamCard key={stream.id} stream={stream} />)}</div> : <p className="creator-profile-state">No streams are live right now.</p>}
      </section>
      <section className="creator-profile-leaderboard" aria-labelledby="creator-monthly-leaderboard-title">
        <div className="creator-profile-section-heading"><div><p className="supporter-home-eyebrow">COMMUNITY SPOTLIGHT</p><h2 id="creator-monthly-leaderboard-title">Monthly supporter leaderboard</h2></div><span>{monthLabel}</span></div>
        {leaders.length ? <>
          <ol className={`creator-leader-podium${visibleLeaders.length === 2 ? " has-two" : ""}${visibleLeaders.length === 1 ? " has-one" : ""}`}>{visibleLeaders.map((leader, index) => <li className={`creator-leader-place place-${index + 1}`} key={leader.uniqueId || leader.viewerName}>
            {index === 0 && <span className="creator-leader-crown" aria-label="Top supporter">♛</span>}
            <span className="creator-leader-avatar">{leader.viewerName.slice(0, 1).toUpperCase()}</span>
            <strong className="creator-leader-podium-name">{leader.viewerName}</strong>
            <span className="creator-leader-podium-amount">₹{leader.amountRupees.toLocaleString("en-IN")}</span>
            <small>{leader.tips} {leader.tips === 1 ? "Super Chat" : "Super Chats"}</small>
            <div className="creator-leader-podium-step">{index + 1}</div>
          </li>)}</ol>
          {leaders.length > 3 && <>
            {showAllLeaders && <ol className="creator-leader-more-list">{leaders.slice(3).map((leader, index) => <li key={leader.uniqueId || leader.viewerName}><span>#{index + 4}</span><strong>{leader.viewerName}<small>{leader.tips} {leader.tips === 1 ? "Super Chat" : "Super Chats"}</small></strong><b>₹{leader.amountRupees.toLocaleString("en-IN")}</b></li>)}</ol>}
            <button className="creator-show-more" type="button" aria-expanded={showAllLeaders} onClick={() => setShowAllLeaders((shown) => !shown)}>{showAllLeaders ? "Show less" : "Show more supporters"}</button>
          </>}
        </> : <p className="creator-profile-state">No Super Chats this month yet. Be the first supporter!</p>}
      </section>
      <section className="creator-profile-streams" aria-labelledby="creator-past-title">
        <div className="creator-profile-section-heading"><div><p className="supporter-home-eyebrow">STREAM ARCHIVE</p><h2 id="creator-past-title">Past live streams</h2></div></div>
        {pastStreams.length ? <>
          <div className="creator-profile-stream-grid compact">{visiblePastStreams.map((stream) => <StreamCard key={stream.id} stream={stream} />)}</div>
          {pastStreams.length > 6 && <button className="creator-show-more" type="button" aria-expanded={showAllPastStreams} onClick={() => setShowAllPastStreams((shown) => !shown)}>{showAllPastStreams ? "Show fewer past streams" : `Show all ${pastStreams.length} past streams`}</button>}
        </> : <p className="creator-profile-state">No past streams yet.</p>}
      </section>
    </>}
  </main>;
}

function StreamCard({ stream }) {
  const isLive = stream.status === "LIVE";
  return <article className="creator-profile-stream">
    <div className="creator-stream-card-top"><span className={`creator-stream-status${isLive ? " is-live" : ""}`}>{isLive ? "LIVE NOW" : "PAST STREAM"}</span><span className="creator-stream-date">{new Date(stream.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</span></div>
    <h3>{stream.title}</h3>
    <Link className="btn btn-primary" to={`/watch/${encodeURIComponent(stream.slug)}`}>{isLive ? "Watch stream" : "View stream"}<span aria-hidden="true"> →</span></Link>
  </article>;
}

function CommunityIcon({ platform }) {
  if (platform === "instagram") return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle className="community-icon-dot" cx="17.5" cy="6.8" r="1" /></svg>;
  if (platform === "youtube") return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.6 7.2a2.9 2.9 0 0 0-2-2C17.8 4.7 12 4.7 12 4.7s-5.8 0-7.6.5a2.9 2.9 0 0 0-2 2A30 30 0 0 0 2 12a30 30 0 0 0 .4 4.8 2.9 2.9 0 0 0 2 2c1.8.5 7.6.5 7.6.5s5.8 0 7.6-.5a2.9 2.9 0 0 0 2-2A30 30 0 0 0 22 12a30 30 0 0 0-.4-4.8Z" /><path className="community-icon-cutout" d="m10 15.5 5.2-3.5L10 8.5z" /></svg>;
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.7 5.2A18 18 0 0 0 15.2 4l-.6 1.2a16 16 0 0 0-5.2 0L8.8 4a18 18 0 0 0-4.5 1.2C1.5 9.4.7 13.5 1.1 17.5a18 18 0 0 0 5.5 2.8l1.2-2a12 12 0 0 1-1.9-.9l.5-.4a13 13 0 0 0 11.2 0l.5.4a12 12 0 0 1-1.9.9l1.2 2a18 18 0 0 0 5.5-2.8c.5-4.7-.8-8.7-3.2-12.3ZM8.7 14.8c-1.1 0-2-.9-2-2.1s.9-2.1 2-2.1 2 .9 2 2.1-.9 2.1-2 2.1Zm6.6 0c-1.1 0-2-.9-2-2.1s.9-2.1 2-2.1 2 .9 2 2.1-.9 2.1-2 2.1Z" /></svg>;
}
