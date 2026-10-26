import { useEffect, useMemo, useRef, useState } from "react";
import { getTheme } from "../themeEngine/themes.js";
import "./SuperChatCard.css";

const ENTRANCE_CLASS = {
  "rise-in": "sc-anim-rise",
  "slide-in": "sc-anim-rise",
  "pop-in": "sc-anim-pop sc-anim-rise",
  "glitch-in": "sc-anim-glitch",
  "zoom-in": "sc-anim-rise",
};

const CORNER_CLASS = { rounded: "sc-corner-rounded", sharp: "sc-corner-sharp", pixel: "sc-corner-sharp" };

const INTENSITY_SCALE = { low: 0.6, medium: 1, high: 1.5 };
const PARTICLE_COUNT = { low: 3, medium: 6, high: 10 };

/**
 * Renders ANY theme for ANY tier. Theme controls the shell — palette,
 * font, corner style, particles, entrance animation. Tier controls the
 * accent — the color bar/glow and the amount badge. This is what
 * "amount -> tier; streamer theme -> appearance" means in code, and why
 * there's exactly one card component instead of one per theme.
 */
export default function SuperChatCard({ superChat, themeId, onExpire, animationDelayMs = 0 }) {
  // Snapshot the theme at mount time. If the streamer changes the theme
  // while this card is already on screen, it keeps rendering under the
  // theme that was active when it appeared rather than reskinning
  // mid-animation — only cards created after the change use the new theme.
  const [mountedThemeId] = useState(themeId);
  const theme = useMemo(() => getTheme(mountedThemeId), [mountedThemeId]);

  const durationMs = Math.max(1, Number(superChat.durationSeconds) || 10) * 1000;
  const [remainingMs, setRemainingMs] = useState(() => animationDelayMs > 0
    ? animationDelayMs + durationMs
    : new Date(superChat.expiresAt).getTime() - Date.now());
  const messageDisplaySeconds = superChat.messageDurationSeconds ?? superChat.durationSeconds;
  const initialMessageEnd = new Date(superChat.createdAt).getTime() + messageDisplaySeconds * 1000;
  const [messageVisible, setMessageVisible] = useState(() => Boolean(superChat.message)
    && (animationDelayMs > 0 || Date.now() < initialMessageEnd));
  const intervalRef = useRef(null);
  const timeoutRef = useRef(null);

  // Every card owns its own independent timer — never a shared/global
  // interval. N cards on screen means N independent timeouts, each
  // computed from that card's own expiresAt.
  useEffect(() => {
    const expiresAtMs = animationDelayMs > 0
      ? Date.now() + animationDelayMs + durationMs
      : new Date(superChat.expiresAt).getTime();
    setRemainingMs(Math.max(0, expiresAtMs - Date.now()));

    intervalRef.current = setInterval(() => {
      setRemainingMs(Math.max(0, expiresAtMs - Date.now()));
    }, 250);

    const msLeft = Math.max(0, expiresAtMs - Date.now());
    timeoutRef.current = setTimeout(() => onExpire(superChat.id), msLeft);

    return () => {
      clearInterval(intervalRef.current);
      clearTimeout(timeoutRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [superChat.id, superChat.expiresAt, animationDelayMs, durationMs]);

  useEffect(() => {
    if (!superChat.message) return undefined;
    const createdAt = animationDelayMs > 0 ? Date.now() + animationDelayMs : new Date(superChat.createdAt).getTime();
    const messageEndsAt = createdAt + messageDisplaySeconds * 1000;
    const msLeft = Math.max(0, messageEndsAt - Date.now());
    if (msLeft === 0) {
      setMessageVisible(false);
      return undefined;
    }
    const timeout = setTimeout(() => setMessageVisible(false), msLeft);
    return () => clearTimeout(timeout);
  }, [superChat.id, superChat.createdAt, superChat.message, messageDisplaySeconds, animationDelayMs]);

  const totalMs = durationMs;
  const progress = Math.max(0, Math.min(1, remainingMs / totalMs));
  const elapsedProgress = 1 - progress;
  const isExiting = remainingMs <= 0;
  // Keep the compact name-and-amount layout whenever there is no message
  // to show, or after the configured message display time has elapsed.
  const isCompact = !messageVisible;

  const intensityScale = INTENSITY_SCALE[superChat.animationIntensity] ?? 1;
  const baseGlowPx = theme.glowIntensity === "strong" ? 32 : theme.glowIntensity === "soft" ? 16 : 0;

  const cardStyle = {
    background: theme.cardStyle ? undefined : theme.palette.surface,
    borderColor: theme.cardStyle ? undefined : theme.palette.border,
    fontFamily: theme.bodyFont,
    "--sc-tier-color": superChat.tierColor,
    boxShadow:
      baseGlowPx === 0
        ? undefined
        : `0 0 ${baseGlowPx * intensityScale}px ${superChat.tierColor}55, 0 0 ${
            (theme.glowIntensity === "strong" ? 12 : 6) * intensityScale
          }px ${theme.palette.glow}44`,
  };

  return (
    <div
      className={[
        "sc-card",
        CORNER_CLASS[theme.corners],
        theme.surface === "glass" ? "sc-glass" : "",
        theme.cardStyle ? `sc-game-card sc-game-${theme.cardStyle}` : "",
        isCompact ? "sc-compact" : "",
        ENTRANCE_CLASS[theme.entrance],
        isExiting ? "sc-anim-fadeout" : "",
      ].join(" ")}
      style={cardStyle}
      role="status"
      aria-label={`Super Chat from ${superChat.viewerName}, ₹${superChat.amountRupees}`}
    >
      {theme.textureCss && <div className="sc-texture" style={{ backgroundImage: theme.textureCss }} />}
      <Particles style={theme.particles} color={superChat.tierColor} intensity={superChat.animationIntensity} />

      {theme.cardStyle && <div className="sc-game-overline"><span>✦</span> SUPERCHAT <span>✦</span></div>}

      <div className="sc-header">
        <div className="sc-identity">
          {theme.cardStyle
            ? <span className="sc-theme-mark" aria-hidden="true">{theme.mark}</span>
            : <span className="sc-avatar" aria-hidden="true">{(superChat.viewerName || "?").slice(0, 1).toUpperCase()}</span>}
          <div className="sc-identity-copy">
            <p className="sc-name" style={{ fontFamily: theme.displayFont, color: theme.palette.text }}>
              {superChat.viewerName}
              {superChat.isDemo && <span className="sc-demo-badge">Demo</span>}
              {superChat.monthlyRank && <span className={`sc-supporter-crown rank-${superChat.monthlyRank}`}>👑 #{superChat.monthlyRank}</span>}
            </p>
            {superChat.supporterUniqueId && <small className="sc-supporter-id">@{superChat.supporterUniqueId}</small>}
            <p className="sc-tier-label" style={{ color: theme.palette.subtext }}>{superChat.tierLabel}</p>
          </div>
        </div>
        <div
          className="sc-amount"
          style={{ background: `${superChat.tierColor}2a`, color: superChat.tierColor, borderColor: `${superChat.tierColor}88` }}
        >
          ₹{superChat.amountRupees}
        </div>
      </div>

      {superChat.superStickerEmoji && (
        <div className="sc-super-sticker" aria-label={`Super Sticker: ${superChat.superStickerName || "Sticker"}`}>
          <span className="sc-super-sticker-emoji" aria-hidden="true">{superChat.superStickerEmoji}</span>
          <span className="sc-super-sticker-name">{superChat.superStickerName || "Super Sticker"}</span>
        </div>
      )}

      {superChat.message && messageVisible && (
        <p className="sc-message" style={{ color: theme.palette.text }}>
          {superChat.message}
        </p>
      )}

      <div className="sc-timer" aria-label="Super Chat time remaining">
        <div className="sc-progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(elapsedProgress * 100)}>
          <div className="sc-progress-fill" style={{ width: `${elapsedProgress * 100}%` }} />
        </div>
      </div>
    </div>
  );
}

function Particles({ style, color, intensity }) {
  if (style === "none") return null;

  if (style === "scanlines") {
    const opacity = { low: 0.1, medium: 0.2, high: 0.32 }[intensity] ?? 0.2;
    return (
      <div
        className="sc-scanlines"
        style={{ opacity, backgroundImage: `repeating-linear-gradient(0deg, ${color}33 0px, transparent 1px, transparent 3px)` }}
      />
    );
  }

  const count = PARTICLE_COUNT[intensity] ?? 6;
  const items = Array.from({ length: count });
  const animName = { sparkles: "sparkle-float", confetti: "confetti-fall", pixels: "sparkle-float", embers: "ember-rise", petals: "petal-drift" }[style];

  return (
    <div className="sc-particles">
      {items.map((_, i) => (
        <span
          key={i}
          className={style === "confetti" ? "sc-particle sc-particle-confetti" : "sc-particle"}
          style={{
            left: `${(100 / (count + 1)) * (i + 1)}%`,
            background: color,
            animation: `${animName} ${1.6 + (i % 3) * 0.4}s ease-in ${i * 0.15}s infinite`,
          }}
        />
      ))}
    </div>
  );
}
