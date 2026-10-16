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
      setSettings(payload.settings);
      setStatus(payload.status);
      setSuperChats(payload.activeSuperChats);
    });

    socket.on(RT_EVENTS.SUPERCHAT_NEW, (sc) => {
      setSuperChats((prev) => [...prev, sc]);
      if (playSoundTips && sc.soundTipAudioUrl) {
        const audio = new Audio(resolveSoundUrl(sc.soundTipAudioUrl));
        audio.play().catch((error) => {
          onSoundPlaybackError?.(error?.name === "NotAllowedError"
            ? "Browser blocked sound playback. Use Test sound on the streamer dashboard first."
            : "Could not play this sound. Check that its audio URL is publicly accessible.");
        });
      }
    });

    socket.on(RT_EVENTS.SUPERCHAT_DELETED, ({ id }) => {
      setSuperChats((prev) => prev.filter((sc) => sc.id !== id));
    });

    socket.on(RT_EVENTS.THEME_CHANGED, ({ themeId: newTheme }) => setThemeId(newTheme));
    socket.on(RT_EVENTS.SETTINGS_UPDATED, ({ settings: s }) => setSettings(s));
    socket.on(RT_EVENTS.STREAM_ENDED, () => setStatus("ENDED"));

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [streamId, playSoundTips, onSoundPlaybackError]);

  // Called by a SuperChatCard when its own independent timer expires, so
  // it disappears locally without waiting on a server round-trip.
  const expireLocally = useCallback((id) => {
    setSuperChats((prev) => prev.filter((sc) => sc.id !== id));
  }, []);

  return { connected, themeId, settings, status, superChats, expireLocally, socketRef };
}
