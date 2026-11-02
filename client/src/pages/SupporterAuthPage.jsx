import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import BrandLogo from "../components/BrandLogo.jsx";
import "./SupporterAuthPage.css";

export default function SupporterAuthPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const query = new URLSearchParams(location.search);
  const returnTo = query.get("returnTo") || "/";
  const [mode, setMode] = useState("login");
  const [displayName, setDisplayName] = useState("");
  const [uniqueId, setUniqueId] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    const payload = mode === "register" ? { displayName, uniqueId, email, password } : { email, password };
    const { ok, data } = await api.post(`/supporters/${mode}`, payload);
    setLoading(false);
    if (!ok) {
      setError(data?.details?.fieldErrors ? "Check the name, unique ID, email, and password fields." : data?.error || "Could not sign in.");
      return;
    }
    navigate(returnTo.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/", { replace: true });
  }

  return (
    <main className="supporter-auth-page">
      <Link to="/" className="supporter-auth-brand"><BrandLogo /></Link>
      <section className="supporter-auth-card">
        <div className="supporter-auth-icon" aria-hidden="true">✨</div>
        <h1>{mode === "register" ? "Join the supporters" : "Welcome back"}</h1>
        <p>Keep your supporter identity and monthly leaderboard progress across streams.</p>
        <div className="supporter-auth-tabs">
          <button type="button" className={mode === "login" ? "active" : ""} onClick={() => { setMode("login"); setError(""); }}>Log in</button>
          <button type="button" className={mode === "register" ? "active" : ""} onClick={() => { setMode("register"); setError(""); }}>Create account</button>
        </div>
        <form onSubmit={submit}>
          {mode === "register" && <>
            <label>Display name<input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Name shown on support" maxLength={40} required /></label>
            <label>Unique supporter ID<input className="input" value={uniqueId} onChange={(e) => setUniqueId(e.target.value.replace(/[^a-zA-Z0-9_]/g, "").slice(0, 24))} placeholder="e.g. gamer_rahul" minLength={3} maxLength={24} required /><small>Letters, numbers, and underscores; 3–24 characters.</small></label>
          </>}
          <label>Email<input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" maxLength={120} required /><small>Enter a valid email address. Your payment receipt will be sent there.</small></label>
          <label>Password<span className="supporter-password-field"><input className="input" type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === "register" ? "At least 8 characters" : "Your password"} minLength={mode === "register" ? 8 : 1} maxLength={128} required autoComplete={mode === "login" ? "current-password" : "new-password"} /><button className="supporter-password-toggle" type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword}>{showPassword ? "Hide" : "Show"}</button></span></label>
          {mode === "login" && <Link to="/forgot-password?type=supporter" className="supporter-forgot-password">Forgot password?</Link>}
          {error && <p className="supporter-auth-error" role="alert">{error}</p>}
          <button className="btn btn-primary" type="submit" disabled={loading}>{loading ? "Please wait…" : mode === "register" ? "Create supporter account" : "Log in"}</button>
        </form>
        <Link to="/" className="supporter-auth-back">Back to SuperHype</Link>
      </section>
    </main>
  );
}
