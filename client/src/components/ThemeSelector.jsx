import { THEMES } from "../themeEngine/themes.js";
import "./ThemeSelector.css";

export default function ThemeSelector({ activeThemeId, onSelect, disabled }) {
  return (
    <div className="theme-grid">
      {THEMES.map((theme) => {
        const active = theme.id === activeThemeId;
        return (
          <button
            key={theme.id}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(theme.id)}
            className={`theme-card ${active ? "theme-card-active" : ""}`}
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
          </button>
        );
      })}
    </div>
  );
}
