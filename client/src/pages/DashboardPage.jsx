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
import HomeBrandLink from "../components/HomeBrandLink.jsx";
import FeatureStore from "../components/FeatureStore.jsx";
import { resolveSoundUrl } from "../utils/soundUrl.js";
import "./DashboardPage.css";

const TABS = ["Overview", "Theme", "Tiers", "Sound tips", "Stickers", "Community links", "Moderation", "Analytics"];

const BUILT_IN_SOUND_TIPS = [
  { name: 'Depression Indian', audioUrl: '/sounds/depression-indian.mp3', priceRupees: 20 },
  { name: 'Indian Sorry', audioUrl: '/sounds/indian-sorry.mp3', priceRupees: 20 },
  { name: 'Nahi Main Nahi Maanta', audioUrl: '/sounds/nahi-main-nahi-maanta.mp3', priceRupees: 20 },
  { name: 'Sad Music', audioUrl: '/sounds/sad_music.mp3', priceRupees: 20 },
  { name: 'What Are You Doing', audioUrl: '/sounds/what_are_you_doing.mp3', priceRupees: 20 },
];

export default function DashboardPage() {
  const { streamId } = useParams();
  const navigate = useNavigate();
  const [stream, setStream] = useState(null);
  const [history, setHistory] = useState([]);
  const [tab, setTab] = useState("Overview");
  const [savingTheme, setSavingTheme] = useState(false);
  const [savingTiers, setSavingTiers] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [billing, setBilling] = useState({ entitlements: {}, products: [], recentOrders: [] });
  const [requestedProductId, setRequestedProductId] = useState("");
  const [subscriptionOpen, setSubscriptionOpen] = useState(false);
  const { themeId, superChats, expireLocally, connected } = useStreamSocket(streamId);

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
    const { ok, data } = await api.get(`/superchats/${streamId}?take=all`);
    if (ok) setHistory(data.superChats);
  }, [streamId]);

  const loadBilling = useCallback(async () => {
    const { ok, data } = await api.get("/entitlements");
    if (ok) setBilling(data);
  }, []);

  const refreshFeatureData = useCallback(async () => {
    await Promise.all([loadBilling(), loadStream()]);
  }, [loadBilling, loadStream]);

  const clearRequestedProduct = useCallback(() => setRequestedProductId(""), []);
  function requestPurchase(productId) {
    setRequestedProductId(productId);
    setSubscriptionOpen(true);
  }

  useEffect(() => {
    loadStream();
    loadHistory();
    loadBilling();
  }, [loadStream, loadHistory, loadBilling]);

  useEffect(() => {
    const id = setInterval(loadHistory, 8000);
    return () => clearInterval(id);
  }, [loadHistory]);

  useEffect(() => {
    const nextExpiry = Object.values(billing.entitlements || {})
      .map(Date.parse)
      .filter((timestamp) => timestamp > Date.now())
      .sort((a, b) => a - b)[0];
    if (!nextExpiry) return undefined;
    const timer = setTimeout(() => { loadBilling(); loadStream(); }, Math.max(0, nextExpiry - Date.now() + 20));
    return () => clearTimeout(timer);
  }, [billing.entitlements, loadBilling, loadStream]);

  async function updateTheme(newThemeId) {
    setSavingTheme(true);
    const { ok, data } = await api.patch(`/streams/${streamId}/theme`, { themeId: newThemeId });
    if (ok) setStream((s) => (s ? { ...s, activeThemeId: newThemeId } : s));
    else if (data?.code === "FEATURE_LOCKED") requestPurchase(data.productId);
    setSavingTheme(false);
  }

  async function saveTiers(tiers) {
    setSavingTiers(true);
    const { ok, data } = await api.patch(`/streams/${streamId}/tiers`, { tiers });
    setSavingTiers(false);
    if (!ok) {
      const details = data?.details;
      const firstDetail = details?.formErrors?.[0] || Object.values(details?.fieldErrors || {}).flat()[0];
      throw new Error(firstDetail || data?.error || "Could not save tiers");
    }
    setStream((s) => (s ? { ...s, tierConfig: tiers } : s));
  }

  async function deleteSuperChat(id) {
    await api.del(`/superchats/id/${id}`);
    setHistory((prev) => prev.map((s) => (s.id === id ? { ...s, isDeleted: true } : s)));
    expireLocally(id);
  }

  async function showSuperChat(id) {
    const { ok, data } = await api.post(`/superchats/id/${id}/show`, {});
    if (!ok) throw new Error(data?.error || "Could not show this Super Chat.");
  }

  async function endStream() {
    if (!confirm("End this stream? Viewers will be disconnected and no further Super Chats can be sent.")) return;
    await api.patch(`/streams/${streamId}`, { action: "end" });
    setStream((s) => (s ? { ...s, status: "ENDED" } : s));
  }

  if (loadError) return <><HomeBrandLink /><main className="dash-loading">{loadError}</main></>;
  if (!stream) return <><HomeBrandLink /><main className="dash-loading">Loading dashboard…</main></>;

  const viewerUrl = `${window.location.origin}/watch/${stream.slug}`;
  const overlayUrl = `${window.location.origin}/overlay/${stream.slug}`;

  return (
    <>
    <HomeBrandLink />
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
      <QRShare viewerUrl={viewerUrl} overlayUrl={overlayUrl} />

      <nav className="dash-tabs">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`dash-tab ${tab === t ? "dash-tab-active" : ""}`}>
            {t}
          </button>
        ))}
        <button type="button" className="dash-tab dash-subscription-tab" onClick={() => setSubscriptionOpen(true)}>Subscription</button>
      </nav>

      <div className="dash-body">
        <div className="dash-main">
          {tab === "Overview" && (
            <div className="dash-overview">
              <DemoControls streamId={stream.id} />
              <SettingsForm streamId={stream.id} initial={stream.settings} readerAvailable={isEntitlementActive(billing.entitlements, "superchat_reader")} onPurchase={requestPurchase} />
            </div>
          )}
          {tab === "Theme" && <ThemeSelector activeThemeId={themeId || stream.activeThemeId} entitlements={billing.entitlements} onSelect={updateTheme} onPurchase={requestPurchase} disabled={savingTheme} />}
          {tab === "Tiers" && <TierConfigurator tiers={stream.tierConfig} onSave={saveTiers} saving={savingTiers} />}
          {tab === "Sound tips" && <SoundTipsForm key={stream.id} streamId={stream.id} initial={stream.soundTips || []} onSaved={(soundTips) => setStream((s) => ({ ...s, soundTips }))} />}
          {tab === "Stickers" && <SuperStickersForm key={stream.id} streamId={stream.id} initial={stream.superStickers || []} onSaved={(superStickers) => setStream((s) => ({ ...s, superStickers }))} />}
          {tab === "Community links" && <StreamerProfileForm key={stream.id} streamId={stream.id} initial={stream.socialLinks || {}} />}
          {tab === "Moderation" && <ModerationPanel superChats={history} onDelete={deleteSuperChat} onShow={showSuperChat} />}
          {tab === "Analytics" && <AnalyticsPanel superChats={history} />}
        </div>

        {/* Live preview — exactly what viewers currently see, driven by the same socket state. */}
        {tab === "Moderation" ? <aside className="dash-preview dash-moderation-preview">
          <ModerationPreviewPanel superChats={history} />
        </aside> : <aside className="dash-preview">
          {[...superChats].reverse().map((sc) => (
            <SuperChatCard key={sc.id} superChat={sc} themeId={themeId || stream.activeThemeId} onExpire={expireLocally} />
          ))}
        </aside>}
      </div>
    </main>
    {subscriptionOpen && <div className="feature-store-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSubscriptionOpen(false); }}>
      <section className="feature-store-modal" role="dialog" aria-modal="true" aria-labelledby="subscription-dialog-title">
        <button type="button" className="feature-store-modal-close" onClick={() => setSubscriptionOpen(false)} aria-label="Close subscription">×</button>
        <h2 id="subscription-dialog-title" className="feature-store-modal-title">Subscription</h2>
        <FeatureStore products={billing.products} entitlements={billing.entitlements} recentOrders={billing.recentOrders} requestedProductId={requestedProductId} onClearRequested={clearRequestedProduct} onRefresh={refreshFeatureData} />
      </section>
    </div>}
    </>
  );
}

function isEntitlementActive(entitlements, featureKey) {
  const now = Date.now();
  const keys = featureKey === "theme:neon" ? [] : [featureKey, "all_features"];
  return keys.some((key) => entitlements?.[key] && Date.parse(entitlements[key]) > now);
}

function ModerationPreviewPanel({ superChats }) {
  const visible = superChats.filter((chat) => !chat.isDeleted);
  return <section className="mod-preview-panel" aria-labelledby="mod-preview-title">
    <div className="mod-panel-heading">
      <h2 id="mod-preview-title">Stream Super Chats</h2>
      <span>{visible.length}</span>
    </div>
    <p className="mod-preview-help">Hover over a card to read its message.</p>
    {visible.length === 0 ? <p className="mod-empty">No Super Chats for this stream yet.</p> : (
      <ul className="mod-preview-list">
        {visible.map((chat, index) => <li key={chat.id}>
          <article className="dashboard-superchat-alert-card mod-preview-alert-card" aria-label={`${chat.viewerName} sent ₹${Number(chat.amountRupees).toLocaleString("en-IN")}`}>
            <div className="dashboard-superchat-alert-top">
              <strong>{chat.viewerName}</strong>
              {index === 0 && <span className="mod-preview-rank">♛ #1</span>}
              {chat.isDemo && <span className="dashboard-superchat-history-demo">Demo</span>}
              <span className="dashboard-superchat-alert-amount">₹{Number(chat.amountRupees).toLocaleString("en-IN")}</span>
            </div>
            {chat.message && <p className="dashboard-superchat-history-message">{chat.message}</p>}
            <small className="dashboard-superchat-alert-meta">@{chat.supporterUniqueId || "supporter"} · {new Date(chat.createdAt).toLocaleString()}</small>
          </article>
        </li>)}
      </ul>
    )}
  </section>;
}

function SoundTipsForm({ streamId, initial = [], onSaved }) {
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

  async function addBuiltInSounds() {
    const existingUrls = new Set(items.map((item) => item.audioUrl));
    const additions = BUILT_IN_SOUND_TIPS.filter((sound) => !existingUrls.has(sound.audioUrl)).map((sound) => ({ ...sound, id: crypto.randomUUID() }));
    if (additions.length) await save([...items, ...additions]);
  }

  const missingBuiltInCount = BUILT_IN_SOUND_TIPS.filter((sound) => !items.some((item) => item.audioUrl === sound.audioUrl)).length;

  return <section className="settings-form card">
    <div><h2 className="settings-title">Sound tip pack</h2><p className="settings-help">Add a name, public HTTPS audio URL or a local /sounds/file.mp3 path, and extra price. This pack is shared across your streams.</p></div>
    {items.map((item) => <div className="soundtip-row" key={item.id}>
      <div><strong>{item.name}</strong><label className="soundtip-price">Extra price (₹)<input className="input settings-num" type="number" min="1" max="100000" value={item.priceRupees} onChange={(e) => setItems((current) => current.map((sound) => sound.id === item.id ? { ...sound, priceRupees: Number(e.target.value) } : sound))} /></label></div>
      <audio controls preload="none" src={resolveSoundUrl(item.audioUrl)} />
      <button type="button" className="btn btn-primary" disabled={saving} onClick={() => save(items)}>Save price</button>
      <button type="button" className="btn btn-danger" disabled={saving} onClick={() => save(items.filter((sound) => sound.id !== item.id))}>Remove</button>
    </div>)}
    {missingBuiltInCount > 0 && <button type="button" className="btn btn-primary" disabled={saving || items.length + missingBuiltInCount > 20} onClick={addBuiltInSounds}>Add {missingBuiltInCount} built-in sound{missingBuiltInCount === 1 ? "" : "s"} (₹20 each)</button>}
    <form className="soundtip-add" onSubmit={add}>
      <input className="input" placeholder="Sound name" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} required />
      <input className="input" placeholder="https://… or /sounds/file.mp3" value={audioUrl} onChange={(e) => setAudioUrl(e.target.value)} required />
      <label className="settings-row">Extra price (₹)<input className="input settings-num" type="number" min={1} max={100000} value={priceRupees} onChange={(e) => setPriceRupees(Number(e.target.value))} required /></label>
      {error && <p className="auth-error">{error}</p>}
      <button className="btn btn-primary" disabled={saving || items.length >= 20}>{saving ? "Saving…" : "Add sound"}</button>
    </form>
  </section>;
}

function SuperStickersForm({ streamId, initial = [], onSaved }) {
  const [items, setItems] = useState(initial);
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("");
  const [priceRupees, setPriceRupees] = useState(10);
  const [animated, setAnimated] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save(next) {
    setSaving(true); setError("");
    const { ok, data } = await api.patch(`/streams/${streamId}/super-stickers`, { superStickers: next });
    setSaving(false);
    if (!ok) { setError(data?.error || "Could not save stickers"); return false; }
    setItems(data.superStickers); onSaved(data.superStickers); return true;
  }

  async function add(e) {
    e.preventDefault();
    if (!name.trim() || !emoji.trim()) return;
    const next = [...items, { id: crypto.randomUUID(), name: name.trim(), emoji: emoji.trim(), priceRupees: Number(priceRupees), animated }];
    if (await save(next)) { setName(""); setEmoji(""); setPriceRupees(10); setAnimated(false); }
  }

  return <section className="settings-form card">
    <div><h2 className="settings-title">Super Sticker pack</h2><p className="settings-help">Manage the stickers and prices available across all your streams. Classic stickers display for 30 seconds; animated stickers display for 50 seconds.</p></div>
    {items.map((item) => <div className="sticker-admin-row" key={item.id}><span className="sticker-admin-emoji">{item.emoji}</span><div><strong>{item.name}</strong><small>₹{item.priceRupees} · {item.animated ? "Animated" : "Classic"}</small></div><button type="button" className="btn btn-danger" disabled={saving} onClick={() => save(items.filter((sticker) => sticker.id !== item.id))}>Remove</button></div>)}
    {!items.length && <p className="settings-help">No stickers in your pack. Add one below.</p>}

    <form className="sticker-add" onSubmit={add}>
      <input className="input" placeholder="Sticker name" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} required />
      <input className="input sticker-emoji-input" placeholder="Emoji (e.g. 🎉)" maxLength={16} value={emoji} onChange={(e) => setEmoji(e.target.value)} required />
      <label className="settings-row">Price (₹)<input className="input settings-num" type="number" min={1} max={100000} value={priceRupees} onChange={(e) => setPriceRupees(Number(e.target.value))} required /></label>
      <label className="settings-row">Animated sticker<input type="checkbox" checked={animated} onChange={(e) => setAnimated(e.target.checked)} /></label>
      {error && <p className="auth-error">{error}</p>}
      <button className="btn btn-primary" disabled={saving || items.length >= 100}>{saving ? "Saving…" : "Add sticker"}</button>
    </form>
  </section>;
}

function StreamerProfileForm({ streamId, initial }) {
  const [profile, setProfile] = useState({ instagramHandle: "", youtubeUrl: "", discordUrl: "", ...initial });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  async function save(e) {
    e.preventDefault(); setSaving(true); setNotice("");
    const { ok, data } = await api.patch(`/streams/${streamId}/profile`, profile);
    setSaving(false);
    setNotice(ok ? "Community links saved. They now appear on your public streamer page and all your streams." : data?.error || "Could not save community links.");
  }

  return <form className="settings-form card" onSubmit={save}>
    <div><h2 className="settings-title">Your community links</h2><p className="settings-help">Add your social and community links. They appear in the separate “Join us” section on your public streamer page and are shared across your streams.</p></div>
    <label className="settings-field">Instagram ID<input className="input" placeholder="yourname" value={profile.instagramHandle} onChange={(e) => setProfile((s) => ({ ...s, instagramHandle: e.target.value }))} maxLength={40} /></label>
    <label className="settings-field">YouTube channel URL<input className="input" type="url" placeholder="https://youtube.com/@yourchannel" value={profile.youtubeUrl} onChange={(e) => setProfile((s) => ({ ...s, youtubeUrl: e.target.value }))} maxLength={300} /></label>
    <label className="settings-field">Discord invite URL<input className="input" type="url" placeholder="https://discord.gg/yourinvite" value={profile.discordUrl} onChange={(e) => setProfile((s) => ({ ...s, discordUrl: e.target.value }))} maxLength={300} /></label>
    {notice && <p className="settings-help" role="status">{notice}</p>}
    <button className="btn btn-primary" disabled={saving}>{saving ? "Saving…" : "Save community links"}</button>
  </form>;
}

function SettingsForm({ streamId, initial, readerAvailable, onPurchase }) {
  const [settings, setSettings] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [savingSoundSetting, setSavingSoundSetting] = useState(false);
  const [soundSettingNotice, setSoundSettingNotice] = useState("");
  const [savingHindiReader, setSavingHindiReader] = useState(false);
  const [hindiReaderNotice, setHindiReaderNotice] = useState("");

  async function save() {
    setSaving(true);
    await api.patch(`/streams/${streamId}/settings`, settings);
    setSaving(false);
  }

  async function toggleSoundEnabled() {
    if (savingSoundSetting) return;
    const nextSettings = { ...settings, soundEnabled: !settings.soundEnabled };
    setSavingSoundSetting(true);
    setSoundSettingNotice("");
    const { ok, data } = await api.patch(`/streams/${streamId}/settings`, nextSettings);
    setSavingSoundSetting(false);
    if (!ok) {
      setSoundSettingNotice(data?.error || "Could not update Super Chat sound.");
      return;
    }
    setSettings(data.settings);
    setSoundSettingNotice(data.settings.soundEnabled
      ? "Super Chat sounds are on. Supporters can choose a sound tip."
      : "Super Chat sounds are off. Sound tip options are hidden from supporters.");
  }
  async function toggleHindiReader() {
    if (savingHindiReader) return;
    const nextSettings = { ...settings, readSuperChatsInHindi: !settings.readSuperChatsInHindi };
    setSavingHindiReader(true);
    setHindiReaderNotice("");
    const { ok, data } = await api.patch(`/streams/${streamId}/settings`, nextSettings);
    setSavingHindiReader(false);
    if (!ok) {
      setHindiReaderNotice(data?.error || "Could not update the Super Chat reader.");
      return;
    }
    setSettings(data.settings);
    setHindiReaderNotice(`Super Chat reader is ${data.settings.readSuperChatsInHindi ? "on" : "off"}.`);
  }

  return (
    <div className="settings-form card">
      <p className="settings-title">Stream settings</p>
<div className="settings-row">
        <span>Sound on new Super Chats</span>
        <button type="button" className={`btn ${settings.soundEnabled ? "btn-danger" : "btn-primary"}`} onClick={toggleSoundEnabled} disabled={savingSoundSetting} aria-pressed={Boolean(settings.soundEnabled)}>
          {savingSoundSetting ? "Saving…" : settings.soundEnabled ? "Turn off" : "Turn on"}
        </button>
      </div>
      <p className="settings-help">{soundSettingNotice || (settings.soundEnabled ? "When on, Super Chat alerts can play a sound tip." : "When off, supporters won’t see sound tip options.")}</p>
      <div className="settings-row">
        <span>Super Chat voice reader <small>(overlay webpage)</small></span>
        <button type="button" className={`btn ${settings.readSuperChatsInHindi ? "btn-danger" : "btn-primary"}`} onClick={readerAvailable ? toggleHindiReader : () => onPurchase("superchat_reader")} disabled={savingHindiReader} aria-pressed={Boolean(settings.readSuperChatsInHindi)}>
          {savingHindiReader ? "Saving…" : !readerAvailable ? "Unlock · ₹100 / 6 months" : settings.readSuperChatsInHindi ? "Turn off" : "Turn on"}
        </button>
      </div>
      <p className="settings-help">{hindiReaderNotice || (readerAvailable ? "When on, the overlay reads the supporter name and message after the alert. Open the overlay audio test once to allow browser speech." : "Unlock the reader for six months, or choose the all-features monthly plan.")}</p>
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
      <label className="settings-row">
        <span>Cards visible at once (Chats + Stickers)</span>
        <select
          className="input settings-select"
          value={settings.maxVisibleSuperChats ?? 5}
          onChange={(e) => setSettings((s) => ({ ...s, maxVisibleSuperChats: Number(e.target.value) }))}
        >
          {Array.from({ length: 10 }, (_, i) => i + 1).map((count) => <option key={count} value={count}>{count}</option>)}
        </select>
      </label>
      <p className="settings-help">Super Chats and Super Stickers share this limit and one queue. The next card appears when any visible card finishes.</p>
      <button onClick={save} disabled={saving} className="btn btn-primary">
        {saving ? "Saving…" : "Save settings"}
      </button>
    </div>
  );
}
