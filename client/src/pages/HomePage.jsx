import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api.js";
import BrandLogo from "../components/BrandLogo.jsx";
import "./HomePage.css";

export default function HomePage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [uniqueName, setUniqueName] = useState("");
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [streams, setStreams] = useState([]);
  const [newTitle, setNewTitle] = useState("");
  const [profile, setProfile] = useState({ instagramHandle: "", youtubeUrl: "", discordUrl: "", verificationStatus: "NOT_REQUESTED", verificationCode: "" });
  const [savedYouTubeUrl, setSavedYouTubeUrl] = useState("");
  const [profileNotice, setProfileNotice] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);

  async function loadStreams() {
    const { ok, data } = await api.get("/streams");
    if (ok) {
      setStreams(data.streams);
      setAuthed(true);
      const profileResult = await api.get("/streams/profile");
      if (profileResult.ok) {
        setProfile((current) => ({ ...current, ...profileResult.data.profile }));
        setSavedYouTubeUrl(profileResult.data.profile.youtubeUrl || "");
      }
    } else {
      setAuthed(false);
    }
  }

  useEffect(() => {
    loadStreams();
  }, []);

  async function submitAuth(e) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const { ok, data } = await api.post(`/auth/${mode}`, mode === "register" ? { email, password, displayName, uniqueName } : { email, password });
    if (!ok) {
      setError(data?.error || "Something went wrong");
    } else {
      await loadStreams();
    }
    setLoading(false);
  }

  async function createStream(e) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const { ok, data } = await api.post("/streams", { title: newTitle });
    if (ok) {
      navigate(`/dashboard/${data.stream.id}`);
    } else {
      setError(data?.error || "Could not create stream");
    }
  }

  async function saveVerificationProfile(e) {
    e.preventDefault(); setProfileSaving(true); setProfileNotice("");
    const { ok, data } = await api.patch("/streams/profile", profile);
    setProfileSaving(false);
    if (ok) {
      setProfile((current) => ({ ...current, ...data.profile }));
      setSavedYouTubeUrl(data.profile.youtubeUrl || "");
      setProfileNotice("YouTube link saved. You can now request verification.");
    }
    else setProfileNotice(data?.error || "Could not save the YouTube link.");
  }

  async function requestStreamerVerification() {
    setProfileSaving(true); setProfileNotice("");
    const { ok, data } = await api.post("/streams/verification", {});
    setProfileSaving(false);
    if (ok) { setProfile((current) => ({ ...current, verificationStatus: data.verificationStatus, verificationCode: data.verificationCode })); setProfileNotice("Request sent. Add the code to your YouTube channel description for admin review."); }
    else setProfileNotice(data?.error || "Could not send the request.");
  }

  async function logout() {
    await api.del("/auth/login");
    setAuthed(false);
    setStreams([]);
  }

  return (
    <main className="home-page">
      <div className="home-intro">
        <span className="home-eyebrow">CREATOR SUPPORT, MADE LIVE</span>
        <h1 className="home-title"><a className="home-title-home-link" href="/" aria-label="Go to SuperHype home"><BrandLogo /></a></h1>
        <p className="home-subtitle">Streamers: create an account to start and manage your own streams. Supporters: search live streams, watch, and send Super Chats.</p>
      </div>

      {!authed ? (
        <form onSubmit={submitAuth} className="auth-card card">
          <div className="auth-tabs">
            <button type="button" onClick={() => setMode("login")} className={`auth-tab ${mode === "login" ? "auth-tab-active" : ""}`}>
              Log in
            </button>
            <button type="button" onClick={() => setMode("register")} className={`auth-tab ${mode === "register" ? "auth-tab-active" : ""}`}>
              Create account
            </button>
          </div>

          {mode === "register" && (
            <><input className="input" placeholder="Display name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required minLength={2} maxLength={40} /><label className="streamer-id-field">Unique streamer ID<input className="input" placeholder="e.g. gamer_rahul" value={uniqueName} onChange={(e) => setUniqueName(e.target.value.replace(/[^a-zA-Z0-9_]/g, ""))} required minLength={3} maxLength={24} pattern="[A-Za-z0-9_]+" autoComplete="username" /><small>Supporters can search this ID. Use 3-24 letters, numbers, or underscores.</small></label></>
          )}
          <input className="input" placeholder="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <div className="auth-password-field">
            <input className="input" placeholder="Password" type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete={mode === "login" ? "current-password" : "new-password"} />
            <button className="auth-password-toggle" type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword}>{showPassword ? "Hide" : "Show"}</button>
          </div>
          {mode === "login" && <a className="forgot-password-link" href="/forgot-password?type=streamer">Forgot password?</a>}
          {error && <p className="auth-error">{error}</p>}
          <button type="submit" disabled={loading} className="btn btn-primary auth-submit">
            {loading ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}
          </button>
        </form>
      ) : (
        <div className="streams-panel">
          <div className="streams-header">
            <h2 className="streams-title">Your streams</h2>
            <button onClick={logout} className="logout-btn">
              Log out
            </button>
          </div>

          {profile.verificationStatus === "VERIFIED" ? <p className="streamer-verified-notice" role="status">Your channel is verified.</p> : <form className="streamer-verification-card card" onSubmit={saveVerificationProfile}>
            <p className="home-eyebrow">STREAMER VERIFICATION</p>
            <h2>Verify your channel</h2>
            <p>Add your YouTube channel link. Save it first, then request verification. An admin checks your channel before showing the Verified badge.</p>
            <label>YouTube channel URL<input className="input" type="url" placeholder="https://youtube.com/@yourchannel" value={profile.youtubeUrl} onChange={(event) => setProfile((current) => ({ ...current, youtubeUrl: event.target.value }))} required maxLength={300} /></label>
            <button className="btn btn-primary" disabled={profileSaving}>{profileSaving ? "Saving…" : "Save YouTube link"}</button>
            <div className="streamer-verification-state"><strong>Status: {profile.verificationStatus.replaceAll("_", " ")}</strong>{profile.verificationCode && <p>Add <strong>{profile.verificationCode}</strong> to your YouTube channel description so the admin can confirm it is yours.</p>}</div>
            {profileNotice && <p className="settings-help" role="status">{profileNotice}</p>}
            <button type="button" className="btn btn-primary" onClick={requestStreamerVerification} disabled={profileSaving || !savedYouTubeUrl || profile.youtubeUrl !== savedYouTubeUrl || profile.verificationStatus === "PENDING" || profile.verificationStatus === "VERIFIED"}>{profileSaving ? "Please wait…" : profile.verificationStatus === "PENDING" ? "Request sent — waiting for admin" : profile.verificationStatus === "VERIFIED" ? "Channel verified" : !savedYouTubeUrl || profile.youtubeUrl !== savedYouTubeUrl ? "Save YouTube link to continue" : "Send verification request"}</button>
          </form>}

          <form onSubmit={createStream} className="create-stream-form">
            <input className="input" placeholder="New stream title (e.g. Friday Ranked Grind)" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
            <button className="btn btn-primary">Create</button>
          </form>
          {error && <p className="auth-error">{error}</p>}

          <ul className="stream-list">
            {streams.length === 0 && <li className="stream-empty">No streams yet. Create one to get your dashboard and viewer link.</li>}
            {streams.map((s) => (
              <li key={s.id} className="stream-row card">
                <div>
                  <p className="stream-row-title">{s.title}</p>
                  <p className="stream-row-meta">
                    {s.status === "LIVE" ? "🔴 Live" : "Ended"} · {new Date(s.createdAt).toLocaleString()}
                  </p>
                </div>
                <a href={`/dashboard/${s.id}`} className="stream-row-link">
                  Open dashboard →
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      <section className="home-feature-grid" aria-label="SuperHype features">
        <article><span aria-hidden="true">✨</span><h2>Super Stickers</h2><p>Supporters send classic and animated reactions with your prices.</p></article>
        <article><span aria-hidden="true">👑</span><h2>Monthly champions</h2><p>Recognize top supporters with a separate leaderboard for each stream.</p></article>
        <article><span aria-hidden="true">🔊</span><h2>Sound tips</h2><p>Let your community trigger the sounds you choose.</p></article>
      </section>
      <p className="home-supporter-link"><a href="/">← Back to client home</a></p>
    </main>
  );
}
