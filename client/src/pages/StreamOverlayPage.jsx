import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { api } from "../api.js";
import { useStreamSocket } from "../hooks/useStreamSocket.js";
import SuperChatCard from "../components/SuperChatCard.jsx";
import "./StreamOverlayPage.css";

function readOverlayPosition(slug) {
  if (!slug || typeof window === "undefined") return { x: 12, y: 12, scale: 1 };
  try {
    const saved = JSON.parse(window.localStorage.getItem(`sparkchat-overlay-position:${slug}`) || "null");
    if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) {
      return {
        x: Math.max(0, Math.min(1, saved.x)) * window.innerWidth,
        y: Math.max(0, Math.min(1, saved.y)) * window.innerHeight,
        scale: Number.isFinite(saved.scale) ? Math.max(0.5, Math.min(2.5, saved.scale)) : 1,
      };
    }
  } catch {
    // Keep the default placement when storage is unavailable or invalid.
  }
  return { x: 12, y: 12, scale: 1 };
}

export default function StreamOverlayPage() {
  const { slug } = useParams();
  const [searchParams] = useSearchParams();
  const isWebsitePreview = searchParams.get("preview") === "1";
  const [stream, setStream] = useState(null);
  const [audioNotice, setAudioNotice] = useState("");
  const [position, setPosition] = useState(() => readOverlayPosition(slug));
  const [legendaryReveal, setLegendaryReveal] = useState(null);
  const stackRef = useRef(null);
  const dragRef = useRef(null);
  const positionRef = useRef(position);
  const seenLegendaryRef = useRef(new Set());
  const reportAudioError = useCallback((message) => setAudioNotice(message), []);
  const { themeId, superChats, expireLocally, testHindiVoice, settings, connected } = useStreamSocket(stream?.id || "", {
    playSoundTips: true,
    playNewSuperChatSound: true,
    readSuperChats: true,
    onSoundPlaybackError: reportAudioError,
  });

  async function enableAndTestVoice() {
    setAudioNotice("Testing the Super Chat reader…");
    try {
      await testHindiVoice();
      setAudioNotice("Voice test finished. Keep this preview tab open; new Super Chats will read the supporter name and message.");
    } catch (error) {
      setAudioNotice(error?.message || "Super Chat reader test failed. Check the browser audio permission.");
    }
  }

  const clampPosition = useCallback((x, y) => {
    const rect = stackRef.current?.getBoundingClientRect();
    const maxX = Math.max(8, window.innerWidth - (rect?.width || 0) - 8);
    const maxY = Math.max(8, window.innerHeight - (rect?.height || 0) - 8);
    return {
      x: Math.max(8, Math.min(maxX, x)),
      y: Math.max(8, Math.min(maxY, y)),
    };
  }, []);

  const updatePosition = useCallback((next) => {
    const clamped = clampPosition(next.x, next.y);
    positionRef.current = clamped;
    setPosition(clamped);
    return clamped;
  }, [clampPosition]);

  const updateScale = useCallback((requestedScale) => {
    const rect = stackRef.current?.getBoundingClientRect();
    const currentScale = positionRef.current.scale || 1;
    const baseWidth = (rect?.width || 320) / currentScale;
    const baseHeight = (rect?.height || 64) / currentScale;
    const maxScale = Math.max(0.5, Math.min(
      2.5,
      (window.innerWidth - 16) / baseWidth,
      (window.innerHeight - 16) / baseHeight,
    ));
    const next = { ...positionRef.current, scale: Math.max(0.5, Math.min(maxScale, requestedScale)) };
    positionRef.current = next;
    setPosition(next);
    return next;
  }, []);

  const savePosition = useCallback((next = positionRef.current) => {
    if (!slug) return;
    try {
      window.localStorage.setItem(`sparkchat-overlay-position:${slug}`, JSON.stringify({
        x: next.x / window.innerWidth,
        y: next.y / window.innerHeight,
        scale: next.scale || 1,
      }));
    } catch {
      // Repositioning still works for this page load if storage is unavailable.
    }
  }, [slug]);

  useEffect(() => {
    const next = readOverlayPosition(slug);
    positionRef.current = next;
    setPosition(next);
  }, [slug]);

  useEffect(() => {
    const onResize = () => {
      const next = updatePosition(positionRef.current);
      savePosition(next);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [savePosition, updatePosition]);

  useEffect(() => {
    const newestLegendary = [...superChats].reverse().find((chat) => chat.tierLabel?.trim().toLowerCase() === "legendary");
    if (!newestLegendary || seenLegendaryRef.current.has(newestLegendary.id)) return;
    seenLegendaryRef.current.add(newestLegendary.id);
    setLegendaryReveal(newestLegendary);
  }, [superChats]);

  useEffect(() => {
    if (!legendaryReveal) return undefined;
    const timeout = window.setTimeout(() => setLegendaryReveal(null), 5600);
    return () => window.clearTimeout(timeout);
  }, [legendaryReveal]);

  function onPointerDown(event) {
    if (event.button !== 0) return;
    const rect = stackRef.current?.getBoundingClientRect();
    if (!rect) return;
    const resizing = Boolean(event.target.closest?.(".stream-overlay-resize-handle"));
    dragRef.current = {
      pointerId: event.pointerId,
      mode: resizing ? "resize" : "move",
      startX: event.clientX,
      startY: event.clientY,
      left: rect.left,
      top: rect.top,
      width: rect.width / (positionRef.current.scale || 1),
      height: rect.height / (positionRef.current.scale || 1),
      scale: positionRef.current.scale || 1,
    };
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.mode === "resize") {
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      const scaleChange = Math.max(dx / Math.max(1, drag.width), dy / Math.max(1, drag.height));
      updateScale(drag.scale * (1 + scaleChange));
      return;
    }
    updatePosition({ x: drag.left + event.clientX - drag.startX, y: drag.top + event.clientY - drag.startY });
  }

  function onPointerUp(event) {
    if (!dragRef.current || dragRef.current.pointerId !== event.pointerId) return;
    dragRef.current = null;
    savePosition();
  }

  function onKeyDown(event) {
    if (event.key === "+" || event.key === "=" || event.key === "Add") {
      event.preventDefault();
      savePosition(updateScale(positionRef.current.scale + 0.1));
      return;
    }
    if (event.key === "-" || event.key === "Subtract") {
      event.preventDefault();
      savePosition(updateScale(positionRef.current.scale - 0.1));
      return;
    }
    const offsets = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] };
    const offset = offsets[event.key];
    if (!offset) return;
    event.preventDefault();
    const next = updatePosition({ x: positionRef.current.x + offset[0], y: positionRef.current.y + offset[1] });
    savePosition(next);
  }

  useEffect(() => {
    let cancelled = false;
    setStream(null);
    api.get(`/streams/public/${slug}`).then(({ ok, data }) => {
      if (!cancelled && ok) setStream(data.stream);
    });
    return () => { cancelled = true; };
  }, [slug]);

  useEffect(() => {
    const previousBodyBackground = document.body.style.background;
    document.body.style.background = "transparent";
    return () => { document.body.style.background = previousBodyBackground; };
  }, []);

  return (
    <main className="stream-overlay" aria-label="Live stream alerts">
      {isWebsitePreview && <section className="overlay-audio-preview" aria-label="Website audio test">
        <strong>Website overlay audio</strong>
        <p>Keep this tab open while testing Super Chats from your dashboard.</p>
        <p role="status">Realtime: {connected ? "connected" : "connecting…"} · Reader: {settings?.readSuperChatsInHindi ? "on" : "off — turn it on in the stream dashboard"}</p>
        <button type="button" onClick={enableAndTestVoice}>Enable audio &amp; test Super Chat reader</button>
        {audioNotice && <p role="status" aria-live="polite">{audioNotice}</p>}
      </section>}
      <div
        ref={stackRef}
        className="stream-overlay-stack"
        style={{ left: `${position.x}px`, top: `${position.y}px`, "--overlay-scale": position.scale }}
        role="group"
        aria-label="Super Chat alert stack. Drag a card to move it, drag the corner grip to resize, or use arrow keys and plus/minus when focused."
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
      >
        <button
          className="stream-overlay-resize-handle"
          type="button"
          aria-label="Resize Super Chat cards"
          title="Drag to resize the alert cards"
          onClick={(event) => event.preventDefault()}
        />
        {superChats.map((superChat) => (
          <SuperChatCard
            key={superChat.id}
            superChat={superChat}
            themeId={themeId || stream?.activeThemeId || "neon"}
            onExpire={expireLocally}
            animationDelayMs={superChat.tierLabel?.trim().toLowerCase() === "legendary" ? 5600 : 0}
          />
        ))}
      </div>
      {legendaryReveal && <LegendaryNameReveal key={legendaryReveal.id} superChat={legendaryReveal} />}
    </main>
  );
}

function LegendaryNameReveal({ superChat }) {
  return (
    <div className="legendary-reveal" role="status" aria-label={`Legendary Super Chat from ${superChat.viewerName}`}>
      <div className="legendary-reveal-aura" aria-hidden="true" />
      <div className="legendary-reveal-stars" aria-hidden="true">
        {Array.from({ length: 18 }, (_, index) => (
          <i key={index} style={{ left: `${(index * 47 + 11) % 97}%`, top: `${(index * 31 + 7) % 91}%`, "--star-index": index }} />
        ))}
      </div>
      <div className="legendary-reveal-content">
        <div className="legendary-reveal-kicker"><span /> LEGENDARY SUPPORTER <span /></div>
        <div className="legendary-reveal-name">{superChat.viewerName}</div>
        <div className="legendary-reveal-amount">₹{Number(superChat.amountRupees).toLocaleString("en-IN")}</div>
        {superChat.message && <div className="legendary-reveal-message">{superChat.message}</div>}
      </div>
    </div>
  );
}
