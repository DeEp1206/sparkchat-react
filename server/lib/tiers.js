import { tierConfigSchema } from "./validation.js";

export const DEFAULT_TIERS = [
  { id: "supporter", label: "Supporter", min: 40, max: 79, color: "#1565c0", durationSeconds: 10, messageDurationSeconds: 5, animationIntensity: "low" },
  { id: "booster", label: "Booster", min: 80, max: 199, color: "#0288d1", durationSeconds: 30, messageDurationSeconds: 5, animationIntensity: "low" },
  { id: "spark", label: "Spark", min: 200, max: 399, color: "#2e7d32", durationSeconds: 60, messageDurationSeconds: 5, animationIntensity: "medium" },
  { id: "blaze", label: "Blaze", min: 400, max: 799, color: "#f9a825", durationSeconds: 120, messageDurationSeconds: 5, animationIntensity: "medium" },
  { id: "inferno", label: "Inferno", min: 800, max: 1999, color: "#ef6c00", durationSeconds: 300, messageDurationSeconds: 5, animationIntensity: "high" },
  { id: "mythic", label: "Mythic", min: 2000, max: 3999, color: "#c2185b", durationSeconds: 600, messageDurationSeconds: 5, animationIntensity: "high" },
  { id: "legendary", label: "Legendary", min: 4000, max: 1000000, color: "#c62828", durationSeconds: 900, messageDurationSeconds: 5, animationIntensity: "high" },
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
  if (sorted.length && amountRupees < sorted[0].min) return sorted[0];
  return sorted[sorted.length - 1] || DEFAULT_TIERS[DEFAULT_TIERS.length - 1];
}

export function parseTierConfig(json) {
  return tierConfigSchema.parse(JSON.parse(json));
}

export function serializeTierConfig(tiers) {
  return JSON.stringify(tierConfigSchema.parse(tiers));
}
