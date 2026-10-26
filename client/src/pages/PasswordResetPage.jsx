import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { api } from "../api.js";
import BrandLogo from "../components/BrandLogo.jsx";
import "./PasswordResetPage.css";

export default function PasswordResetPage() {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const accountType = params.get("type") === "supporter" ? "supporter" : "streamer";
  const token = params.get("token") || "";
  const loginUrl = accountType === "supporter" ? "/supporter/auth" : "/streamer";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [complete, setComplete] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError("");
    setNotice("");

    if (token && password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }

    setLoading(true);
    let result;
    try {
      result = token
        ? await api.post("/password-reset/complete", { token, accountType, password })
        : await api.post("/password-reset/request", { email, accountType });
    } catch {
      setError("SuperHype could not reach its server. Start the backend and try again.");
      setLoading(false);
      return;
    }
    setLoading(false);

    if (!result.ok) {
      setError(result.data?.error || (result.status >= 500
        ? "The SuperHype server is unavailable. Make sure the backend is running, then try again."
        : "Could not complete the request. Please try again."));
      return;
    }

    if (token) {
      setComplete(true);
      setNotice("Your password has been updated. Log in using your new password.");
    } else {
      setNotice(result.data?.message || "If an account exists for that email, a reset link will be sent.");
    }
  }

  return (
    <main className="password-reset-page">
      <section className="password-reset-card">
        <Link to="/" className="password-reset-brand"><BrandLogo /></Link>
        <div className="password-reset-icon" aria-hidden="true">🔐</div>
        <h1>{complete ? "Password changed" : token ? "Choose a new password" : "Forgot your password?"}</h1>
        <p>{token
          ? "Set a new password for your SuperHype account. This reset link can only be used once."
          : "Enter the email address on your account. If it matches, we’ll send you a reset link."}</p>

        {complete ? (
          <Link className="btn btn-primary password-reset-submit" to={loginUrl}>Go to log in</Link>
        ) : (
          <form onSubmit={submit}>
            {token ? <>
              <label>New password<input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} maxLength={128} autoComplete="new-password" required /></label>
              <label>Confirm new password<input className="input" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} minLength={8} maxLength={128} autoComplete="new-password" required /></label>
            </> : <label>Email<input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={120} autoComplete="email" required /></label>}
            {error && <p className="password-reset-error" role="alert">{error}</p>}
            {notice && <p className="password-reset-notice" role="status">{notice}</p>}
            <button className="btn btn-primary password-reset-submit" type="submit" disabled={loading}>
              {loading ? "Please wait…" : token ? "Set new password" : "Send reset link"}
            </button>
          </form>
        )}
        {!complete && notice && !token && <p className="password-reset-dev-note">If you’re running SuperHype locally without email settings, check the server terminal for the local reset link.</p>}
        <Link to={loginUrl} className="password-reset-back">Back to log in</Link>
      </section>
    </main>
  );
}
