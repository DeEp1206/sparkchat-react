import { RT_EVENTS, streamRoom } from "./events.js";

let ioInstance = null;

export function setIO(io) {
  ioInstance = io;
}

function toPublicSuperChat(sc) {
  return {
    id: sc.id,
    viewerName: sc.viewerName,
    message: sc.message,
    amountRupees: sc.amountRupees,
    tierId: sc.tierId,
    tierLabel: sc.tierLabel,
    tierColor: sc.tierColor,
    durationSeconds: sc.durationSeconds,
    messageDurationSeconds: sc.messageDurationSeconds ?? 5,
    animationIntensity: sc.animationIntensity || "medium",
    soundTipName: sc.soundTipName || null,
    soundTipAudioUrl: sc.soundTipAudioUrl || null,
    superStickerName: sc.superStickerName || null,
    superStickerEmoji: sc.superStickerEmoji || null,
    supporterUniqueId: sc.supporterUniqueId || null,
    monthlyRank: sc.monthlyRank || null,
    isDemo: sc.isDemo,
    createdAt: sc.createdAt.toISOString ? sc.createdAt.toISOString() : sc.createdAt,
    expiresAt: sc.expiresAt.toISOString ? sc.expiresAt.toISOString() : sc.expiresAt,
  };
}

export function emitSuperChatNew(streamId, superChat) {
  ioInstance?.to(streamRoom(streamId)).emit(RT_EVENTS.SUPERCHAT_NEW, toPublicSuperChat(superChat));
}

export function emitSuperChatReplay(streamId, superChat) {
  const now = new Date();
  const durationSeconds = Math.max(1, Number(superChat.durationSeconds) || 10);
  emitSuperChatNew(streamId, {
    ...superChat,
    id: `${superChat.id}:replay:${Date.now()}`,
    createdAt: now,
    expiresAt: new Date(now.getTime() + durationSeconds * 1000),
  });
}

export function emitSuperChatDeleted(streamId, superChatId) {
  ioInstance?.to(streamRoom(streamId)).emit(RT_EVENTS.SUPERCHAT_DELETED, { id: superChatId });
}

export function emitThemeChanged(streamId, themeId, expiresAt = null) {
  ioInstance?.to(streamRoom(streamId)).emit(RT_EVENTS.THEME_CHANGED, { themeId, expiresAt });
}

export function emitTiersUpdated(streamId, tierConfig) {
  ioInstance?.to(streamRoom(streamId)).emit(RT_EVENTS.TIERS_UPDATED, { tierConfig });
}

export function emitSettingsUpdated(streamId, settings) {
  ioInstance?.to(streamRoom(streamId)).emit(RT_EVENTS.SETTINGS_UPDATED, { settings });
}

export function emitStreamEnded(streamId) {
  ioInstance?.to(streamRoom(streamId)).emit(RT_EVENTS.STREAM_ENDED, {});
}
