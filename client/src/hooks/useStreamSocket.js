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
  const queueRef = useRef({ chats: [], stickers: [] });
  const settingsRef = useRef(null);

  const categoryOf = (sc) => sc.superStickerEmoji ? "stickers" : "chats";
  const settingKeyOf = (category) => category === "stickers" ? "maxVisibleSuperStickers" : "maxVisibleSuperChats";
  const maxVisible = (category) => Math.max(1, Math.min(10, Number(settingsRef.current?.[settingKeyOf(category)]) || 5));
  const countVisible = (items, category) => items.filter((sc) => categoryOf(sc) === category).length;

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
    for (const category of ["chats", "stickers"]) {
      while (countVisible(next, category) < maxVisible(category) && queueRef.current[category].length) {
        const promoted = activateQueuedChat(queueRef.current[category].shift());
        next.push(promoted);
        playSoundTip(promoted);
      }
    }
    next.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    visibleRef.current = next;
    setSuperChats(next);
  };

  const applyMaxVisible = (settings) => {
    settingsRef.current = settings;
    setSettings(settings);
    let visible = [...visibleRef.current];
    for (const category of ["chats", "stickers"]) {
      const categoryItems = visible.filter((sc) => categoryOf(sc) === category);
      const deferred = categoryItems.slice(maxVisible(category));
      if (deferred.length) {
        const deferredIds = new Set(deferred.map((sc) => sc.id));
        visible = visible.filter((sc) => !deferredIds.has(sc.id));
        queueRef.current[category] = [...deferred, ...queueRef.current[category]];
      }
    }
    promoteQueuedItems(visible);
  };

  const receiveSuperChat = (sc) => {
    const category = categoryOf(sc);
    if (countVisible(visibleRef.current, category) < maxVisible(category)) {
      const visible = [...visibleRef.current, sc];
      visible.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
      visibleRef.current = visible;
      setSuperChats(visible);
      playSoundTip(sc);
    } else {
      queueRef.current[category].push(sc);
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
      visibleRef.current = [];
      queueRef.current = { chats: [], stickers: [] };
      for (const sc of ordered) {
        const category = categoryOf(sc);
        if (countVisible(visibleRef.current, category) < maxVisible(category)) visibleRef.current.push(sc);
        else queueRef.current[category].push(sc);
      }
      setSuperChats(visibleRef.current);
    });

    socket.on(RT_EVENTS.SUPERCHAT_NEW, receiveSuperChat);

    socket.on(RT_EVENTS.SUPERCHAT_DELETED, ({ id }) => {
      for (const category of ["chats", "stickers"]) {
        queueRef.current[category] = queueRef.current[category].filter((sc) => sc.id !== id);
      }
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
