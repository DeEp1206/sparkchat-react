import { useEffect, useRef, useState, useCallback } from "react";
import { io } from "socket.io-client";
import { resolveSoundUrl } from "../utils/soundUrl.js";

const RT_EVENTS = {
  SUPERCHAT_NEW: "superchat:new",
  SUPERCHAT_DELETED: "superchat:deleted",
  THEME_CHANGED: "theme:changed",
  SETTINGS_UPDATED: "settings:updated",
  STREAM_ENDED: "stream:ended",
  SYNC_STATE: "sync:state",
  JOIN_STREAM: "join:stream",
};

/**
 * Joins the given stream's realtime room and keeps local state in sync.
 * On every connect (including automatic reconnects and plain page
 * refreshes) it re-joins the room and the server replies with a full
 * SYNC_STATE snapshot, so the client never has to guess what it missed.
 */
export function useStreamSocket(streamId, { playSoundTips = false, onSoundPlaybackError } = {}) {
  const [connected, setConnected] = useState(false);
  const [themeId, setThemeId] = useState(null);
  const [settings, setSettings] = useState(null);
  const [status, setStatus] = useState(null);
  const [superChats, setSuperChats] = useState([]);
  const socketRef = useRef(null);
  const visibleRef = useRef([]);
  const queueRef = useRef([]);
  const settingsRef = useRef(null);

  const maxVisible = () => Math.max(1, Math.min(10, Number(settingsRef.current?.maxVisibleSuperChats) || 5));

  const playSoundTip = (sc) => {
    if (!playSoundTips || !sc.soundTipAudioUrl) return;
    const audio = new Audio(resolveSoundUrl(sc.soundTipAudioUrl));
    audio.play().catch((error) => {
      onSoundPlaybackError?.(error?.name === "NotAllowedError"
        ? "Browser blocked sound playback. Use Test sound on the streamer dashboard first."
        : "Could not play this sound. Check that its audio URL is publicly accessible.");
    });
  };

  const activateQueuedChat = (sc) => {
    const now = Date.now();
    return {
      ...sc,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + Math.max(1, Number(sc.durationSeconds) || 10) * 1000).toISOString(),
    };
  };

  const promoteQueuedItems = (visible = visibleRef.current) => {
    const next = [...visible];
    while (next.length < maxVisible() && queueRef.current.length) {
      const promoted = activateQueuedChat(queueRef.current.shift());
      next.push(promoted);
      playSoundTip(promoted);
    }
    next.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    visibleRef.current = next;
    setSuperChats(next);
  };

  const applyMaxVisible = (settings) => {
    settingsRef.current = settings;
    setSettings(settings);
    let visible = [...visibleRef.current];
    const deferred = visible.slice(maxVisible());
    if (deferred.length) {
      visible = visible.slice(0, maxVisible());
      queueRef.current = [...deferred, ...queueRef.current];
    }
    promoteQueuedItems(visible);
  };

  const receiveSuperChat = (sc) => {
    if (visibleRef.current.length < maxVisible()) {
      const visible = [...visibleRef.current, sc];
      visible.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
      visibleRef.current = visible;
      setSuperChats(visible);
      playSoundTip(sc);
    } else {
      queueRef.current.push(sc);
    }
  };

  useEffect(() => {
    if (!streamId) return;

    const socket = io({ path: "/socket.io" });
    socketRef.current = socket;

    const join = () => socket.emit(RT_EVENTS.JOIN_STREAM, streamId);

    socket.on("connect", () => {
      setConnected(true);
      join();
    });
    socket.on("disconnect", () => setConnected(false));

    socket.on(RT_EVENTS.SYNC_STATE, (payload) => {
      setThemeId(payload.activeThemeId);
      settingsRef.current = payload.settings;
      setSettings(payload.settings);
      setStatus(payload.status);
      const ordered = [...payload.activeSuperChats].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
      visibleRef.current = ordered.slice(0, maxVisible());
      queueRef.current = ordered.slice(maxVisible());
      setSuperChats(visibleRef.current);
    });

    socket.on(RT_EVENTS.SUPERCHAT_NEW, receiveSuperChat);

    socket.on(RT_EVENTS.SUPERCHAT_DELETED, ({ id }) => {
      queueRef.current = queueRef.current.filter((sc) => sc.id !== id);
      promoteQueuedItems(visibleRef.current.filter((sc) => sc.id !== id));
    });

    socket.on(RT_EVENTS.THEME_CHANGED, ({ themeId: newTheme }) => setThemeId(newTheme));
    socket.on(RT_EVENTS.SETTINGS_UPDATED, ({ settings: s }) => applyMaxVisible(s));
    socket.on(RT_EVENTS.STREAM_ENDED, () => setStatus("ENDED"));

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [streamId, playSoundTips, onSoundPlaybackError]);

  // Called by a SuperChatCard when its own independent timer expires, so
  // it disappears locally without waiting on a server round-trip.
  const expireLocally = useCallback((id) => {
    promoteQueuedItems(visibleRef.current.filter((sc) => sc.id !== id));
  }, []);

  return { connected, themeId, settings, status, superChats, expireLocally, socketRef };
}
