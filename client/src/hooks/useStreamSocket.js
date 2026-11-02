import { useEffect, useRef, useState, useCallback } from "react";
import { io } from "socket.io-client";
import { resolveSoundUrl } from "../utils/soundUrl.js";
import { DEFAULT_THEME_ID } from "../themeEngine/themes.js";
import { createEspeak } from "@spelling-creator/spellophone/browser";
import espeakWasmUrl from "@spelling-creator/spellophone/wasm/espeak-ng.wasm?url";

const RT_EVENTS = {
  SUPERCHAT_NEW: "superchat:new",
  SUPERCHAT_DELETED: "superchat:deleted",
  THEME_CHANGED: "theme:changed",
  SETTINGS_UPDATED: "settings:updated",
  STREAM_ENDED: "stream:ended",
  SYNC_STATE: "sync:state",
  JOIN_STREAM: "join:stream",
};

function getLocalVoice(locale) {
  if (typeof window === "undefined" || !window.speechSynthesis) return null;
  const voices = window.speechSynthesis.getVoices().filter((voice) => voice.localService);
  const normalizedLocale = locale.toLowerCase();
  const matchingVoices = voices.filter((voice) => voice.lang.toLowerCase() === normalizedLocale);
  const sameLanguageVoices = voices.filter((voice) => voice.lang.split("-")[0].toLowerCase() === normalizedLocale.split("-")[0]);
  return matchingVoices.find((voice) => /female|swara|heera|priya|aditi|aarti|neerja|neha|tara|kavya|rhea|sara|anuja|veena/i.test(voice.name)) || matchingVoices[0] || sameLanguageVoices[0] || null;
}

function speakWithBrowserVoice(text, voice) {
  if (!voice || typeof SpeechSynthesisUtterance === "undefined" || !window.speechSynthesis) return Promise.resolve(false);
  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text);
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || (/^[\x00-\x7f]*$/.test(text) ? "en-IN" : "hi-IN");
    utterance.rate = 0.88;
    utterance.pitch = 1.02;
    let settled = false;
    const finish = (success) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      utterance.onend = null;
      utterance.onerror = null;
      resolve(success);
    };
    const timeout = window.setTimeout(() => finish(false), Math.max(8000, text.length * 250));
    utterance.onend = () => finish(true);
    utterance.onerror = () => finish(false);
    window.speechSynthesis.speak(utterance);
  });
}

function readerEnabled(settings) {
  if (!settings?.readSuperChatsInHindi) return false;
  const expiresAt = settings.readSuperChatsExpiresAt;
  return !expiresAt || Date.parse(expiresAt) > Date.now();
}


/**
 * Joins the given stream's realtime room and keeps local state in sync.
 * On every connect (including automatic reconnects and plain page
 * refreshes) it re-joins the room and the server replies with a full
 * SYNC_STATE snapshot, so the client never has to guess what it missed.
 */
export function useStreamSocket(streamId, { playSoundTips = false, playNewSuperChatSound = false, readSuperChats = false, onSoundPlaybackError } = {}) {
  const [connected, setConnected] = useState(false);
  const [themeId, setThemeId] = useState(null);
  const [settings, setSettings] = useState(null);
  const [status, setStatus] = useState(null);
  const [superChats, setSuperChats] = useState([]);
  const socketRef = useRef(null);
  const visibleRef = useRef([]);
  const queueRef = useRef([]);
  const settingsRef = useRef(null);
  const audioContextRef = useRef(null);
  const speechQueueRef = useRef(Promise.resolve());
  const espeakRef = useRef(null);
  const espeakLoadingRef = useRef(null);
  const activeAudioRef = useRef(new Set());
  const activeSpeechSourcesRef = useRef(new Set());
  const themeExpiryTimerRef = useRef(null);
  const readerExpiryTimerRef = useRef(null);

  const setThemeWithExpiry = useCallback((nextThemeId, expiresAt = null) => {
    window.clearTimeout(themeExpiryTimerRef.current);
    setThemeId(nextThemeId);
    const remaining = expiresAt ? Date.parse(expiresAt) - Date.now() : 0;
    if (nextThemeId !== DEFAULT_THEME_ID && remaining > 0) {
      themeExpiryTimerRef.current = window.setTimeout(() => setThemeId(DEFAULT_THEME_ID), remaining);
    } else if (nextThemeId !== DEFAULT_THEME_ID && expiresAt) {
      setThemeId(DEFAULT_THEME_ID);
    }
  }, []);

  const applyStreamSettings = useCallback((nextSettings) => {
    window.clearTimeout(readerExpiryTimerRef.current);
    const settings = { ...nextSettings };
    settingsRef.current = settings;
    setSettings(settings);
    const remaining = settings.readSuperChatsExpiresAt ? Date.parse(settings.readSuperChatsExpiresAt) - Date.now() : 0;
    if (settings.readSuperChatsInHindi && remaining > 0) {
      readerExpiryTimerRef.current = window.setTimeout(() => {
        const expiredSettings = { ...settingsRef.current, readSuperChatsInHindi: false };
        settingsRef.current = expiredSettings;
        setSettings(expiredSettings);
      }, remaining);
    } else if (settings.readSuperChatsInHindi && settings.readSuperChatsExpiresAt) {
      const expiredSettings = { ...settings, readSuperChatsInHindi: false };
      settingsRef.current = expiredSettings;
      setSettings(expiredSettings);
    }
  }, []);

  // Unlock Web Audio synchronously from the preview button click. Delayed
  // HTMLAudioElement.play() after WASM loading is blocked as autoplay.
  const unlockAudio = useCallback(() => {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return Promise.reject(new Error("Web Audio is unavailable in this browser."));
    const context = audioContextRef.current || new AudioContextClass();
    audioContextRef.current = context;
    return context.resume().then(() => {
      if (context.state !== "running") throw new Error("Browser did not enable overlay audio. Check site sound permissions.");
    });
  }, []);

  const maxVisible = () => Math.max(1, Math.min(10, Number(settingsRef.current?.maxVisibleSuperChats) || 5));

  const playSoundTip = (sc) => {
    if (!settingsRef.current?.soundEnabled) return Promise.resolve();
    if (playSoundTips && sc.soundTipAudioUrl) {
      const audio = new Audio(resolveSoundUrl(sc.soundTipAudioUrl));
      activeAudioRef.current.add(audio);
      return new Promise((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          activeAudioRef.current.delete(audio);
          audio.removeEventListener("ended", finish);
          audio.removeEventListener("error", onError);
          resolve();
        };
        const onError = (error) => {
          if (settled) return;
          onSoundPlaybackError?.(error?.name === "NotAllowedError"
            ? "Browser blocked sound playback. Allow audio for the overlay browser source."
            : "Could not play this sound. Check that its audio URL is publicly accessible.");
          if (playNewSuperChatSound) playNewChatChime().then(finish);
          else finish();
        };
        audio.addEventListener("ended", finish, { once: true });
        audio.addEventListener("error", onError, { once: true });
        audio.play().catch(onError);
      });
    }
    return playNewSuperChatSound ? playNewChatChime() : Promise.resolve();
  };

  const playNewChatChime = () => {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return Promise.resolve();
    const context = audioContextRef.current || new AudioContextClass();
    audioContextRef.current = context;
    return new Promise((resolve) => {
      const play = () => {
        const gain = context.createGain();
        gain.gain.setValueAtTime(0.0001, context.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.11, context.currentTime + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.62);
        gain.connect(context.destination);
        [660, 880, 1108].forEach((frequency, index) => {
          const oscillator = context.createOscillator();
          const start = context.currentTime + index * 0.13;
          oscillator.type = "sine";
          oscillator.frequency.setValueAtTime(frequency, start);
          oscillator.connect(gain);
          oscillator.start(start);
          oscillator.stop(start + 0.19);
        });
        window.setTimeout(resolve, 700);
      };
      if (context.state === "suspended") context.resume().then(play).catch(resolve);
      else play();
    });
  };

  const speakSuperChat = async (sc, force = false) => {
    const message = String(sc.message || "").trim();
    const viewerName = String(sc.viewerName || "").trim();
    const amount = Number(sc.amountRupees);
    const amountText = Number.isFinite(amount)
      ? `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(amount)} rupees`
      : "your support";
    const thankYou = `Thank you for ${amountText}.`;
    const spokenText = [viewerName, thankYou, message].filter(Boolean).join(". ");
    if ((!force && (!readSuperChats || !readerEnabled(settingsRef.current))) || !message) return;

    const isHindiText = /[\u0900-\u097f]/u.test(message);
    const browserVoice = getLocalVoice(isHindiText ? "hi-IN" : "en-IN");
    try {
      // Let the browser use its default voice if this device has no matching local voice.
      if (await speakWithBrowserVoice(spokenText, browserVoice)) return;
    } catch {
      // Use the bundled offline voice if browser speech fails.
    }

    if (!espeakRef.current) {
      if (!espeakLoadingRef.current) {
        espeakLoadingRef.current = createEspeak({
          dataUrl: new URL("/tts/espeak-ng-data/", window.location.origin),
          wasmUrl: espeakWasmUrl,
          languages: ["en", "hi"],
          fallback: () => import("@spelling-creator/spellophone/wasm2js"),
        }).then((engine) => {
          espeakRef.current = engine;
          return engine;
        }).finally(() => {
          espeakLoadingRef.current = null;
        });
      }
      await espeakLoadingRef.current;
    }

    const voice = isHindiText
      ? { language: "hi", gender: "female" }
      : { language: "en", gender: "female" };
    const { samples, sampleRate } = espeakRef.current.synthesize(spokenText, { voice, rate: 150, pitch: 48, range: 45 });
    if (!samples?.length) throw new Error("The voice engine returned no audio.");
    const context = audioContextRef.current;
    if (!context || context.state !== "running") {
      throw new Error("Overlay audio is locked. Click “Enable audio & test Super Chat reader” in this preview tab first.");
    }
    const audioBuffer = context.createBuffer(1, samples.length, sampleRate);
    const channel = audioBuffer.getChannelData(0);
    for (let index = 0; index < samples.length; index += 1) channel[index] = samples[index] / 32768;
    const source = context.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(context.destination);
    activeSpeechSourcesRef.current.add(source);
    await new Promise((resolve, reject) => {
      source.onended = () => {
        activeSpeechSourcesRef.current.delete(source);
        resolve();
      };
      try { source.start(); }
      catch (error) {
        activeSpeechSourcesRef.current.delete(source);
        reject(error);
      }
    });
  };

  const playAlert = (sc) => {
    if (!readSuperChats || !readerEnabled(settingsRef.current)) {
      playSoundTip(sc);
      return;
    }
    speechQueueRef.current = speechQueueRef.current
      .then(() => playSoundTip(sc))
      .then(() => speakSuperChat(sc))
      .catch((error) => {
        console.warn("SuperHype Hindi reader failed:", error);
        onSoundPlaybackError?.(error?.message || "Hindi voice could not play. Open Website Preview and use its audio test button.");
      });
  };

  useEffect(() => {
    if (!playSoundTips && !playNewSuperChatSound) return undefined;
    const unlock = () => {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      const context = audioContextRef.current || new AudioContextClass();
      audioContextRef.current = context;
      if (context.state === "suspended") context.resume().catch(() => {});
    };
    window.addEventListener("pointerdown", unlock, true);
    window.addEventListener("keydown", unlock, true);
    return () => {
      window.removeEventListener("pointerdown", unlock, true);
      window.removeEventListener("keydown", unlock, true);
    };
  }, [playSoundTips, playNewSuperChatSound]);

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
      playAlert(promoted);
    }
    next.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    visibleRef.current = next;
    setSuperChats(next);
  };

  const applyMaxVisible = (settings) => {
    applyStreamSettings(settings);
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
      playAlert(sc);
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
      setThemeWithExpiry(payload.activeThemeId, payload.themeExpiresAt);
      applyStreamSettings(payload.settings);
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

    socket.on(RT_EVENTS.THEME_CHANGED, ({ themeId: newTheme, expiresAt }) => setThemeWithExpiry(newTheme, expiresAt));
    socket.on(RT_EVENTS.SETTINGS_UPDATED, ({ settings: s }) => applyMaxVisible(s));
    socket.on(RT_EVENTS.STREAM_ENDED, () => setStatus("ENDED"));

    return () => {
      socket.disconnect();
      socketRef.current = null;
      window.clearTimeout(themeExpiryTimerRef.current);
      window.clearTimeout(readerExpiryTimerRef.current);
      activeAudioRef.current.forEach((audio) => {
        audio.pause();
        audio.src = "";
      });
      activeAudioRef.current.clear();
      activeSpeechSourcesRef.current.forEach((source) => { try { source.stop(); } catch {} });
      activeSpeechSourcesRef.current.clear();
      audioContextRef.current?.close().catch(() => {});
      audioContextRef.current = null;
      espeakRef.current?.dispose();
      espeakRef.current = null;
      espeakLoadingRef.current = null;
    };
  }, [streamId, playSoundTips, playNewSuperChatSound, readSuperChats, onSoundPlaybackError, setThemeWithExpiry, applyStreamSettings]);

  // Called by a SuperChatCard when its own independent timer expires, so
  // it disappears locally without waiting on a server round-trip.
  const expireLocally = useCallback((id) => {
    promoteQueuedItems(visibleRef.current.filter((sc) => sc.id !== id));
  }, []);

  const testHindiVoice = useCallback(async () => {
    await unlockAudio();
    await speakSuperChat({ viewerName: "Deep", amountRupees: 100, message: "This is a voice test message." }, true);
  }, [unlockAudio]);

  return { connected, themeId, settings, status, superChats, expireLocally, socketRef, testHindiVoice };
}
