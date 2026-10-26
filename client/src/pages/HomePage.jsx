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
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [streams, setStreams] = useState([]);
  const [newTitle, setNewTitle] = useState("");

  async function loadStreams() {
    const { ok, data } = await api.get("/streams");
    if (ok) {
      setStreams(data.streams);
      setAuthed(true);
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
    const { ok, data } = await api.post(`/auth/${mode}`, mode === "register" ? { email, password, displayName } : { email, password });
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
            <input className="input" placeholder="Display name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
          )}
          <input className="input" placeholder="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <input className="input" placeholder="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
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
