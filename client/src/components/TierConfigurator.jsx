import { useState } from "react";
import "./TierConfigurator.css";

export default function TierConfigurator({ tiers, onSave, saving }) {
  const [draft, setDraft] = useState(tiers);
  const [error, setError] = useState(null);

  function update(index, key, value) {
    setDraft((prev) => prev.map((t, i) => (i === index ? { ...t, [key]: value } : t)));
  }

  function addTier() {
    const lastMax = draft.length ? draft[draft.length - 1].max : 0;
    setDraft((prev) => [
      ...prev,
      { id: `tier-${Date.now()}`, label: "New tier", min: lastMax + 1, max: lastMax + 50, color: "#8b8ffa", durationSeconds: 20, animationIntensity: "medium" },
    ]);
  }

  function removeTier(index) {
    setDraft((prev) => prev.filter((_, i) => i !== index));
  }

  async function save() {
    setError(null);
    try {
      await onSave(draft);
    } catch (e) {
      setError(e.message || "Could not save tiers");
    }
  }

  return (
    <div className="tier-config">
      {draft.map((tier, i) => (
        <div key={tier.id} className="tier-row">
          <input className="input tier-label" value={tier.label} onChange={(e) => update(i, "label", e.target.value)} aria-label="Tier label" />
          <div className="tier-range">
            <span>₹</span>
            <input type="number" className="input tier-num" value={tier.min} onChange={(e) => update(i, "min", Number(e.target.value))} aria-label="Minimum amount" />
            <span>–</span>
            <input type="number" className="input tier-num" value={tier.max} onChange={(e) => update(i, "max", Number(e.target.value))} aria-label="Maximum amount" />
          </div>
          <input type="color" value={tier.color} onChange={(e) => update(i, "color", e.target.value)} className="tier-color" aria-label="Tier color" />
          <div className="tier-duration">
            <input type="number" min={5} max={900} className="input tier-num" value={tier.durationSeconds} onChange={(e) => update(i, "durationSeconds", Number(e.target.value))} aria-label="Duration seconds" />
            <span>sec</span>
          </div>
          <select className="input tier-intensity" value={tier.animationIntensity} onChange={(e) => update(i, "animationIntensity", e.target.value)} aria-label="Animation intensity">
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
          <button type="button" onClick={() => removeTier(i)} className="tier-remove">
            Remove
          </button>
        </div>
      ))}

      <div className="tier-actions">
        <button type="button" onClick={addTier} className="tier-add">
          + Add tier
        </button>
        <button type="button" onClick={save} disabled={saving} className="btn btn-primary">
          {saving ? "Saving…" : "Save tiers"}
        </button>
      </div>
      {error && <p className="tier-error">{error}</p>}
      <p className="tier-hint">
        Tiers must be non-overlapping. Changing tiers only affects future Super Chats — anything already on screen keeps its
        original tier, color, and duration.
      </p>
    </div>
  );
}
