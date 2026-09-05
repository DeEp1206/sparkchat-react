export function streamRoom(streamId) {
  return `stream:${streamId}`;
}

export const RT_EVENTS = {
  SUPERCHAT_NEW: "superchat:new",
  SUPERCHAT_DELETED: "superchat:deleted",
  THEME_CHANGED: "theme:changed",
  TIERS_UPDATED: "tiers:updated",
  SETTINGS_UPDATED: "settings:updated",
  STREAM_ENDED: "stream:ended",
  SYNC_STATE: "sync:state",
  JOIN_STREAM: "join:stream",
};
