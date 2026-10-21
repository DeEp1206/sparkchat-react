import { tierConfigSchema } from "./validation.js";

export const DEFAULT_TIERS = [
  { id: "supporter", label: "Supporter", min: 1, max: 39, color: "#4d8dff", durationSeconds: 10, messageDurationSeconds: 5, animationIntensity: "low" },
  { id: "booster", label: "Booster", min: 40, max: 99, color: "#39d0d8", durationSeconds: 20, messageDurationSeconds: 5, animationIntensity: "low" },
  { id: "spark", label: "Spark", min: 100, max: 199, color: "#f24fb0", durationSeconds: 30, messageDurationSeconds: 5, animationIntensity: "medium" },
  { id: "blaze", label: "Blaze", min: 200, max: 399, color: "#ff4d4d", durationSeconds: 40, messageDurationSeconds: 5, animationIntensity: "medium" },
  { id: "inferno", label: "Inferno", min: 400, max: 699, color: "#ff9a3d", durationSeconds: 45, messageDurationSeconds: 5, animationIntensity: "high" },
  { id: "legendary", label: "Legendary", min: 700, max: 1_000_000, color: "#ffd23d", durationSeconds: 60, messageDurationSeconds: 5, animationIntensity: "high" },
];

/**
 * The single place that implements "amount -> tier, duration, color".
 * Falls back to the highest tier if the amount exceeds every configured
 * range, so an unusually large Super Chat never gets silently mis-tiered.
 */
export function resolveTier(amountRupees, tiers) {
  const sorted = [...tiers].sort((a, b) => a.min - b.min);
  const match = sorted.find((t) => amountRupees >= t.min && amountRupees <= t.max);
  if (match) return match;
  return sorted[sorted.length - 1] || DEFAULT_TIERS[DEFAULT_TIERS.length - 1];
}

export function parseTierConfig(json) {
  return tierConfigSchema.parse(JSON.parse(json));
}

export function serializeTierConfig(tiers) {
  return JSON.stringify(tierConfigSchema.parse(tiers));
}
