import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api.js";
import "./SupporterHomePage.css";

export default function SupporterHomePage() {
  const navigate = useNavigate();
  const [supporter, setSupporter] = useState(null);
  const [slug, setSlug] = useState("");

  useEffect(() => {
    api.get("/supporters/me").then(({ ok, data }) => {
      if (ok) setSupporter(data.supporter);
      else navigate("/supporter/auth?returnTo=%2Fsupporter%2Fhome", { replace: true });
    });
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
  </main>;
}
