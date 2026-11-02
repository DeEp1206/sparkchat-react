import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api.js";
import HomeBrandLink from "../components/HomeBrandLink.jsx";
import "./AdminPage.css";

const TABLES = ["Accounts", "Streams", "Payments", "Super Chats"];
const money = (value) => `₹${Number(value || 0).toLocaleString("en-IN")}`;
const date = (value) => value ? new Date(value).toLocaleString() : "—";

export default function AdminPage() {
  const [configured, setConfigured] = useState(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [data, setData] = useState(null);
  const [tab, setTab] = useState("Accounts");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  const loadDatabase = useCallback(async () => {
    setLoading(true);
    const result = await api.get("/admin/database");
    setLoading(false);
    if (!result.ok) {
      if (result.status === 401) setAuthenticated(false);
      setError(result.data?.error || "Could not read the database.");
      return;
    }
    setData(result.data);
    setError("");
  }, []);

  useEffect(() => {
    let active = true;
    api.get("/admin/session").then((result) => {
      if (!active) return;
      setConfigured(Boolean(result.data?.configured));
      setAuthenticated(Boolean(result.data?.authenticated));
      setLoading(false);
      if (result.data?.authenticated) loadDatabase();
      else if (!result.data?.configured) setError(result.data?.error || "Admin access is not configured.");
    }).catch(() => {
      if (!active) return;
      setConfigured(false);
      setLoading(false);
      setError("Could not reach the server.");
    });
    return () => { active = false; };
  }, [loadDatabase]);

  async function login(event) {
    event.preventDefault();
    setSaving(true); setError("");
    const result = await api.post("/admin/login", { email: loginEmail, password: loginPassword });
    setSaving(false);
    if (!result.ok) { setError(result.data?.error || "Admin login failed."); return; }
    setAuthenticated(true);
    setLoginPassword("");
    await loadDatabase();
  }

  async function logout() {
    await api.del("/admin/login");
    setAuthenticated(false); setData(null); setNotice(""); setError("");
  }

  async function saveAccount(event) {
    event.preventDefault();
    if (!editing) return;
    setSaving(true); setError(""); setNotice("");
    const payload = { email: editing.email };
    if (editing.password) payload.password = editing.password;
    const result = await api.patch(`/admin/accounts/${editing.type}/${editing.id}`, payload);
    setSaving(false);
    if (!result.ok) { setError(result.data?.error || "Could not update the account."); return; }
    setEditing(null);
    setNotice("Account updated. The account owner must log in again.");
    await loadDatabase();
  }

  async function reviewStreamer(id, status) {
    setSaving(true); setError(""); setNotice("");
    const result = await api.patch("/admin/streamers/" + id + "/verification", { status });
    setSaving(false);
    if (!result.ok) { setError(result.data?.error || "Could not update verification."); return; }
    setNotice("Streamer verification updated.");
    await loadDatabase();
  }

  const rows = useMemo(() => {
    if (!data) return [];
    const normalizedSearch = search.trim().toLowerCase();
    let result;
    if (tab === "Accounts") {
      result = [
        ...(data.streamers || []).map((account) => ({ ...account, type: "streamer", kind: "Streamer", detail: `${account.streamCount} streams` })),
        ...(data.supporters || []).map((account) => ({ ...account, type: "supporter", kind: "Supporter", detail: `@${account.uniqueId} · ${account.superChatCount} Super Chats` })),
      ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    } else if (tab === "Streams") result = data.streams || [];
    else if (tab === "Payments") result = data.payments || [];
    else result = data.superChats || [];
    if (!normalizedSearch) return result;
    return result.filter((row) => JSON.stringify(row).toLowerCase().includes(normalizedSearch));
  }, [data, tab, search]);

  if (loading && configured === null) return <><HomeBrandLink /><main className="admin-page"><p>Loading admin access…</p></main></>;

  if (!authenticated) return <>
    <HomeBrandLink />
    <main className="admin-page">
      <section className="admin-card admin-login-card">
        <p className="admin-eyebrow">DATABASE ADMIN</p>
        <h1>Admin login</h1>
        <p className="admin-muted">Sign in to inspect account and stream records.</p>
        {!configured ? <div className="admin-setup-note">Set <code>ADMIN_EMAIL</code> and <code>ADMIN_PASSWORD</code> in the server environment, then restart the server.</div> : <form onSubmit={login} className="admin-form">
          <label>Admin email<input type="email" autoComplete="username" value={loginEmail} onChange={(event) => setLoginEmail(event.target.value)} required /></label>
          <label>Admin password<input type="password" autoComplete="current-password" value={loginPassword} onChange={(event) => setLoginPassword(event.target.value)} required /></label>
          {error && <p className="admin-error" role="alert">{error}</p>}
          <button className="admin-primary" disabled={saving}>{saving ? "Signing in…" : "Sign in"}</button>
        </form>}
        {configured === false && error && <p className="admin-error" role="alert">{error}</p>}
      </section>
    </main>
  </>;

  return <>
    <HomeBrandLink />
    <main className="admin-page admin-page-wide">
      <header className="admin-header">
        <div><p className="admin-eyebrow">DATABASE ADMIN</p><h1>Database records</h1><p className="admin-muted">Passwords are never shown. You can update an email or set a new password for an account.</p></div>
        <button className="admin-secondary" onClick={logout}>Log out</button>
      </header>
      {error && <p className="admin-error" role="alert">{error}</p>}
      {notice && <p className="admin-notice" role="status">{notice}</p>}
      <div className="admin-counts">
        {TABLES.map((name) => {
          const key = name === "Super Chats" ? "superChats" : name.toLowerCase();
          const count = name === "Accounts" ? (data?.counts?.streamers || 0) + (data?.counts?.supporters || 0) : data?.counts?.[key] || 0;
          return <div className="admin-count" key={name}><strong>{count}</strong><span>{name}</span></div>;
        })}
      </div>
      <section className="admin-card admin-database-card">
        <div className="admin-toolbar">
          <div className="admin-tabs">{TABLES.map((name) => <button key={name} className={tab === name ? "active" : ""} onClick={() => { setTab(name); setSearch(""); }}>{name}</button>)}</div>
          <input className="admin-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Search ${tab.toLowerCase()}…`} aria-label={`Search ${tab}`} />
        </div>
        {loading ? <p className="admin-muted">Refreshing records…</p> : <div className="admin-table-wrap">{tab === "Accounts" ? <table>
          <thead><tr><th>Type</th><th>Name</th><th>Email</th><th>Account details</th><th>Verification</th><th>Created</th><th></th></tr></thead>
          <tbody>{rows.map((row) => <tr key={`${row.type}-${row.id}`}><td>{row.kind}</td><td>{row.displayName}</td><td>{row.email}</td><td>{row.detail}</td><td>{row.type === "streamer" ? <><span>{(row.verificationStatus || "NOT_REQUESTED").replaceAll("_", " ")}</span>{row.youtubeUrl && <> · <a href={row.youtubeUrl} target="_blank" rel="noreferrer">YouTube</a></>}{row.verificationStatus === "PENDING" && <><div><small>Check this code on the channel: <strong>{row.verificationCode}</strong></small></div><div className="admin-modal-actions"><button className="admin-primary" disabled={saving} onClick={() => reviewStreamer(row.id, "VERIFIED")}>Approve</button><button className="admin-secondary" disabled={saving} onClick={() => reviewStreamer(row.id, "REJECTED")}>Reject</button></div></>}</> : "—"}</td><td>{date(row.createdAt)}</td><td><button className="admin-secondary" onClick={() => { setEditing({ ...row, password: "" }); setError(""); }}>Manage</button></td></tr>)}</tbody>
        </table> : tab === "Streams" ? <table>
          <thead><tr><th>Title</th><th>Streamer</th><th>Email</th><th>Status</th><th>Chats</th><th>Payments</th><th>Created</th></tr></thead>
          <tbody>{rows.map((row) => <tr key={row.id}><td>{row.title}</td><td>{row.streamer?.displayName}</td><td>{row.streamer?.email}</td><td>{row.status}</td><td>{row.superChatCount}</td><td>{row.paymentCount}</td><td>{date(row.createdAt)}</td></tr>)}</tbody>
        </table> : tab === "Payments" ? <table>
          <thead><tr><th>Viewer</th><th>Amount</th><th>Status</th><th>Stream</th><th>Streamer</th><th>Supporter email</th><th>Created</th></tr></thead>
          <tbody>{rows.map((row) => <tr key={row.id}><td>{row.viewerName}{row.isDemo ? " (Demo)" : ""}</td><td>{money(row.amountRupees)}</td><td>{row.status}</td><td>{row.stream?.title}</td><td>{row.stream?.streamer?.displayName}</td><td>{row.supporter?.email || "—"}</td><td>{date(row.createdAt)}</td></tr>)}</tbody>
        </table> : <table>
          <thead><tr><th>Viewer</th><th>Message</th><th>Amount</th><th>Stream</th><th>Streamer</th><th>Supporter ID</th><th>Created</th><th>State</th></tr></thead>
          <tbody>{rows.map((row) => <tr key={row.id}><td>{row.viewerName}{row.isDemo ? " (Demo)" : ""}</td><td className="admin-message-cell">{row.message || "—"}</td><td>{money(row.amountRupees)}</td><td>{row.stream?.title}</td><td>{row.stream?.streamer?.displayName}</td><td>{row.supporterUniqueId ? `@${row.supporterUniqueId}` : "—"}</td><td>{date(row.createdAt)}</td><td>{row.isDeleted ? "Deleted" : "Visible"}</td></tr>)}</tbody>
        </table>}{rows.length === 0 && <p className="admin-muted admin-empty">No matching records.</p>}</div>}
      </section>
    </main>
    {editing && <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditing(null); }}>
      <section className="admin-card admin-modal" role="dialog" aria-modal="true" aria-labelledby="admin-edit-title">
        <button className="admin-modal-close" onClick={() => setEditing(null)} aria-label="Close">×</button>
        <p className="admin-eyebrow">{editing.kind.toUpperCase()} ACCOUNT</p>
        <h2 id="admin-edit-title">Manage account</h2>
        <p className="admin-muted">Password changes are one-way resets; the existing password cannot be viewed.</p>
        <form className="admin-form" onSubmit={saveAccount}>
          <label>Email<input type="email" value={editing.email} onChange={(event) => setEditing({ ...editing, email: event.target.value })} required maxLength={120} /></label>
          <label>Set new password<input type="password" value={editing.password} onChange={(event) => setEditing({ ...editing, password: event.target.value })} minLength={8} maxLength={128} autoComplete="new-password" placeholder="Leave blank to keep it unchanged" /></label>
          {error && <p className="admin-error" role="alert">{error}</p>}
          <div className="admin-modal-actions"><button type="button" className="admin-secondary" onClick={() => setEditing(null)}>Cancel</button><button className="admin-primary" disabled={saving}>{saving ? "Saving…" : "Save account"}</button></div>
        </form>
      </section>
    </div>}
  </>;
}
