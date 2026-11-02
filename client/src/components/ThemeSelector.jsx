import { THEMES } from "../themeEngine/themes.js";
import "./ThemeSelector.css";

export default function ThemeSelector({ activeThemeId, entitlements = {}, onSelect, onPurchase, disabled }) {
  return (
    <div className="theme-grid">
      {THEMES.map((theme) => {
        const active = theme.id === activeThemeId;
        const ownExpiry = entitlements[`theme:${theme.id}`];
        const bundleExpiry = entitlements.all_features;
        const expiry = [ownExpiry, bundleExpiry]
          .filter((value) => value && Date.parse(value) > Date.now())
          .sort((a, b) => Date.parse(b) - Date.parse(a))[0];
        const free = theme.id === "neon";
        const unlocked = free || Boolean(expiry);
        return (
          <button
            key={theme.id}
            type="button"
            disabled={disabled}
            onClick={() => unlocked ? onSelect(theme.id) : onPurchase?.(`theme:${theme.id}`)}
            className={`theme-card ${active ? "theme-card-active" : ""} ${unlocked ? "" : "theme-card-locked"}`}
            style={{ background: theme.palette.surface }}
            aria-pressed={active}
          >
            <div className="theme-swatch" style={{ background: theme.palette.glow }} aria-hidden="true" />
            <p className="theme-name" style={{ color: theme.palette.text, fontFamily: theme.displayFont }}>
              {theme.name}
            </p>
            <p className="theme-desc" style={{ color: theme.palette.subtext }}>
              {theme.description}
            </p>
            <span className="theme-access-label">{free ? "Free" : unlocked ? `Unlocked until ${new Date(expiry).toLocaleDateString()}` : "₹50 · 6 months"}</span>
          </button>
        );
      })}
    </div>
  );
}
