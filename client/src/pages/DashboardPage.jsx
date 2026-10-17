import { useCallback, useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useStreamSocket } from "../hooks/useStreamSocket.js";
import SuperChatCard from "../components/SuperChatCard.jsx";
import ThemeSelector from "../components/ThemeSelector.jsx";
import TierConfigurator from "../components/TierConfigurator.jsx";
import AnalyticsPanel from "../components/AnalyticsPanel.jsx";
import QRShare from "../components/QRShare.jsx";
import DemoControls from "../components/DemoControls.jsx";
import ModerationPanel from "../components/ModerationPanel.jsx";
import { resolveSoundUrl } from "../utils/soundUrl.js";
import "./DashboardPage.css";

const TABS = ["Overview", "Theme", "Tiers", "Sound tips", "Moderation", "Analytics"];

export default function DashboardPage() {
  const { streamId } = useParams();
  const navigate = useNavigate();
  const [stream, setStream] = useState(null);
  const [history, setHistory] = useState([]);
  const [tab, setTab] = useState("Overview");
  const [savingTheme, setSavingTheme] = useState(false);
  const [savingTiers, setSavingTiers] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [soundPlaybackMessage, setSoundPlaybackMessage] = useState("");

  const reportSoundPlaybackError = useCallback((message) => setSoundPlaybackMessage(message), []);
  const { themeId, superChats, expireLocally, connected } = useStreamSocket(streamId, {
    playSoundTips: true,
    onSoundPlaybackError: reportSoundPlaybackError,
  });

  const loadStream = useCallback(async () => {
    const { ok, status, data } = await api.get(`/streams/${streamId}`);
    if (status === 401) {
      navigate("/");
      return;
    }
    if (!ok) {
      setLoadError("Could not load this stream.");
      return;
    }
    setStream(data.stream);
  }, [streamId, navigate]);

  const loadHistory = useCallback(async () => {
    const { ok, data } = await api.get(`/superchats/${streamId}`);
    if (ok) setHistory(data.superChats);
  }, [streamId]);

  useEffect(() => {
    loadStream();
    loadHistory();
  }, [loadStream, loadHistory]);

  useEffect(() => {
    const id = setInterval(loadHistory, 8000);
    return () => clearInterval(id);
  }, [loadHistory]);

  async function updateTheme(newThemeId) {
    setSavingTheme(true);
    await api.patch(`/streams/${streamId}/theme`, { themeId: newThemeId });
    setStream((s) => (s ? { ...s, activeThemeId: newThemeId } : s));
    setSavingTheme(false);
  }

  async function saveTiers(tiers) {
    setSavingTiers(true);
    const { ok, data } = await api.patch(`/streams/${streamId}/tiers`, { tiers });
    setSavingTiers(false);
    if (!ok) throw new Error(data?.error || "Could not save tiers");
    setStream((s) => (s ? { ...s, tierConfig: tiers } : s));
  }

  async function deleteSuperChat(id) {
    await api.del(`/superchats/id/${id}`);
    setHistory((prev) => prev.map((s) => (s.id === id ? { ...s, isDeleted: true } : s)));
    expireLocally(id);
  }

  async function endStream() {
    if (!confirm("End this stream? Viewers will be disconnected and no further Super Chats can be sent.")) return;
    await api.patch(`/streams/${streamId}`, { action: "end" });
    setStream((s) => (s ? { ...s, status: "ENDED" } : s));
  }

  function testSoundTip() {
    const soundTip = stream.soundTips?.[0];
    if (!soundTip) {
      setSoundPlaybackMessage("Add a sound tip first, then use this button to test it.");
      return;
    }

    setSoundPlaybackMessage("");
    const audio = new Audio(resolveSoundUrl(soundTip.audioUrl));
    audio.onerror = () => setSoundPlaybackMessage("Could not load this audio URL. Check the URL and try its preview in Sound tips.");
    audio.play()
      .then(() => setSoundPlaybackMessage(`Playing “${soundTip.name}”. Sound tips are enabled for this streamer page.`))
      .catch((error) => setSoundPlaybackMessage(error?.name === "NotAllowedError"
        ? "The browser blocked audio. Click Test sound again and allow sound for this site."
        : "Could not play this audio. Check that its URL is publicly accessible."));
  }

  if (loadError) return <main className="dash-loading">{loadError}</main>;
  if (!stream) return <main className="dash-loading">Loading dashboard…</main>;

  const viewerUrl = `${window.location.origin}/watch/${stream.slug}`;

  return (
    <main className="dashboard container">
      <header className="dash-header">
        <div>
          <h1 className="dash-title">{stream.title}</h1>
          <p className="dash-status">
            {stream.status === "LIVE" ? "🔴 Live" : "Ended"} · {connected ? "Realtime connected" : "Connecting…"}
          </p>
        </div>
        <div className="dash-header-actions">
          {stream.status === "LIVE" && (
            <button onClick={endStream} className="btn btn-danger">
              End stream
            </button>
          )}
        </div>
      </header>
      {soundPlaybackMessage && <p className="dash-sound-message" role="status">{soundPlaybackMessage}</p>}

      <QRShare viewerUrl={viewerUrl} />

      <nav className="dash-tabs">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`dash-tab ${tab === t ? "dash-tab-active" : ""}`}>
            {t}
          </button>
        ))}
      </nav>

      <div className="dash-body">
        <div className="dash-main">
          {tab === "Overview" && (
            <div className="dash-overview">
              <DemoControls streamId={stream.id} />
              <SettingsForm streamId={stream.id} initial={stream.settings} />
            </div>
          )}
          {tab === "Theme" && <ThemeSelector activeThemeId={stream.activeThemeId} onSelect={updateTheme} disabled={savingTheme} />}
          {tab === "Tiers" && <TierConfigurator tiers={stream.tierConfig} onSave={saveTiers} saving={savingTiers} />}
          {tab === "Sound tips" && <SoundTipsForm key={stream.id} streamId={stream.id} initial={stream.soundTips || []} onSaved={(soundTips) => setStream((s) => ({ ...s, soundTips }))} onTestSoundTip={testSoundTip} />}
          {tab === "Moderation" && <ModerationPanel superChats={history} onDelete={deleteSuperChat} />}
          {tab === "Analytics" && <AnalyticsPanel superChats={history} />}
        </div>

        {/* Live preview — exactly what viewers currently see, driven by the same socket state. */}
        <aside className="dash-preview">
          <p className="dash-preview-label">Live preview</p>
          {superChats.length === 0 && <p className="dash-preview-empty">No active Super Chats right now.</p>}
          {superChats.map((sc) => (
            <SuperChatCard key={sc.id} superChat={sc} themeId={themeId || stream.activeThemeId} onExpire={expireLocally} />
          ))}
        </aside>
      </div>
    </main>
  );
}

function SoundTipsForm({ streamId, initial = [], onSaved, onTestSoundTip }) {
  const [items, setItems] = useState(initial);
  const [name, setName] = useState("");
  const [audioUrl, setAudioUrl] = useState("");
  const [priceRupees, setPriceRupees] = useState(20);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save(next) {
    setSaving(true); setError("");
    const { ok, data } = await api.patch(`/streams/${streamId}/sound-tips`, { soundTips: next });
    setSaving(false);
    if (!ok) {
      const details = data?.details;
      const firstDetail = details?.formErrors?.[0] || Object.values(details?.fieldErrors || {}).flat()[0];
      setError(firstDetail || data?.error || "Could not save sound tips");
      return false;
    }
    setItems(data.soundTips); onSaved(data.soundTips);
    return true;
  }

  async function add(e) {
    e.preventDefault();
    if (!name.trim() || !audioUrl.trim()) return;
    const next = [...items, { id: crypto.randomUUID(), name: name.trim(), audioUrl: audioUrl.trim(), priceRupees: Number(priceRupees) }];
    if (await save(next)) { setName(""); setAudioUrl(""); }
  }

  return <section className="settings-form card">
    <div><h2 className="settings-title">Sound tip pack</h2><p className="settings-help">Add a name, public HTTPS audio URL or a local /sounds/file.mp3 path, and extra price. This pack is shared across your streams.</p></div>
    {items.map((item) => <div className="soundtip-row" key={item.id}><div><strong>{item.name}</strong><span>₹{item.priceRupees} add-on</span></div><audio controls preload="none" src={resolveSoundUrl(item.audioUrl)} /><button type="button" className="btn" onClick={() => onTestSoundTip(item)}>Test sound</button><button type="button" className="btn btn-danger" disabled={saving} onClick={() => save(items.filter((sound) => sound.id !== item.id))}>Remove</button></div>)}
    <form className="soundtip-add" onSubmit={add}>
      <input className="input" placeholder="Sound name" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} required />
      <input className="input" placeholder="https://… or /sounds/file.mp3" value={audioUrl} onChange={(e) => setAudioUrl(e.target.value)} required />
      <label className="settings-row">Extra price (₹)<input className="input settings-num" type="number" min={1} max={100000} value={priceRupees} onChange={(e) => setPriceRupees(Number(e.target.value))} required /></label>
      {error && <p className="auth-error">{error}</p>}
      <button className="btn btn-primary" disabled={saving || items.length >= 20}>{saving ? "Saving…" : "Add sound"}</button>
    </form>
  </section>;
}

function SettingsForm({ streamId, initial }) {
  const [settings, setSettings] = useState(initial);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    await api.patch(`/streams/${streamId}/settings`, settings);
    setSaving(false);
  }

  return (
    <div className="settings-form card">
      <p className="settings-title">Stream settings</p>
      <label className="settings-row">
        <span>Sound on new Super Chats</span>
        <input type="checkbox" checked={settings.soundEnabled} onChange={(e) => setSettings((s) => ({ ...s, soundEnabled: e.target.checked }))} />
      </label>
      <label className="settings-row">
        <span>Animation intensity</span>
        <select
          className="input settings-select"
          value={settings.animationIntensity}
          onChange={(e) => setSettings((s) => ({ ...s, animationIntensity: e.target.value }))}
        >
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </select>
      </label>
      <label className="settings-row">
        <span>Max message length</span>
        <input
          type="number"
          min={20}
          max={200}
          className="input settings-num"
          value={settings.maxMessageLength}
          onChange={(e) => setSettings((s) => ({ ...s, maxMessageLength: Number(e.target.value) }))}
        />
      </label>
      <button onClick={save} disabled={saving} className="btn btn-primary">
        {saving ? "Saving…" : "Save settings"}
      </button>
    </div>
  );
}
