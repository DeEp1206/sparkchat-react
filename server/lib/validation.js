import { z } from "zod";

export const MESSAGE_MAX_LENGTH = 200;
export const NAME_MAX_LENGTH = 40;
export const MIN_AMOUNT_RUPEES = 1;
export const MAX_AMOUNT_RUPEES = 100000;

// Reject <, >, {, } outright — belt-and-braces against injection on top of
// React's default output escaping on the frontend.
const SAFE_TEXT = /^[^<>{}]*$/;

export const registerSchema = z.object({
  email: z.string().email().max(120),
  password: z.string().min(8).max(128),
  displayName: z.string().min(2).max(NAME_MAX_LENGTH).regex(SAFE_TEXT),
  uniqueName: z.string().trim().min(3).max(24).regex(/^[a-zA-Z0-9_]+$/),
});

export const loginSchema = z.object({
  email: z.string().email().max(120),
  password: z.string().min(1).max(128),
});

export const passwordResetRequestSchema = z.object({
  email: z.string().trim().email().max(120),
  accountType: z.enum(["streamer", "supporter"]),
});

export const passwordResetCompleteSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/i),
  accountType: z.enum(["streamer", "supporter"]),
  password: z.string().min(8).max(128),
});

export const supporterRegisterSchema = z.object({
  displayName: z.string().trim().min(2).max(NAME_MAX_LENGTH).regex(SAFE_TEXT),
  uniqueId: z.string().trim().min(3).max(24).regex(/^[a-zA-Z0-9_]+$/),
  email: z.string().trim().email().max(120),
  password: z.string().min(8).max(128),
});

export const supporterLoginSchema = z.object({
  email: z.string().trim().email().max(120),
  password: z.string().min(1).max(128),
});

export const supporterDisplayNameSchema = z.object({
  displayName: z.string().trim().min(2).max(NAME_MAX_LENGTH).regex(SAFE_TEXT),
});

const optionalHttpsUrl = z.string().trim().max(300).refine((value) => {
  if (!value) return true;
  try { return new URL(value).protocol === "https:"; } catch { return false; }
}, "Use a complete HTTPS link");

export const streamerProfileSchema = z.object({
  instagramHandle: z.string().trim().max(40).regex(/^@?[A-Za-z0-9._]*$/),
  youtubeUrl: optionalHttpsUrl,
  discordUrl: optionalHttpsUrl,
});

export const superStickersSchema = z.array(z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().min(1).max(40).regex(SAFE_TEXT),
  emoji: z.string().trim().min(1).max(16),
  priceRupees: z.number().int().min(1).max(100000),
  animated: z.boolean(),
})).max(100).refine((items) => new Set(items.map((item) => item.id)).size === items.length, "Sticker ids must be unique");

export const createStreamSchema = z.object({
  title: z.string().min(2).max(80).regex(SAFE_TEXT),
});

export const tierSchema = z.object({
  id: z.string().min(1).max(40),
  label: z.string().min(1).max(30).regex(SAFE_TEXT),
  // A zero lower bound is useful as a tier range boundary even though
  // actual Super Chat payments must still be at least ₹1.
  min: z.number().int().min(0),
  max: z.number().int().min(1),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  durationSeconds: z.number().int().min(5).max(900),
  messageDurationSeconds: z.number().int().min(1).max(900).default(5),
  animationIntensity: z.enum(["low", "medium", "high"]),
});

export const tierConfigSchema = z
  .array(tierSchema)
  .min(1)
  .max(12)
  .refine((tiers) => {
    const sorted = [...tiers].sort((a, b) => a.min - b.min);
    for (let i = 0; i < sorted.length; i++) {
      const t = sorted[i];
      if (t.min > t.max) return false;
      const next = sorted[i + 1];
      if (next && t.max >= next.min) return false;
    }
    return true;
  }, "Tier ranges must be non-overlapping and each min must be <= max");

export const streamSettingsSchema = z.object({
  soundEnabled: z.boolean(),
  animationIntensity: z.enum(["low", "medium", "high"]),
  maxMessageLength: z.number().int().min(20).max(MESSAGE_MAX_LENGTH),
  maxVisibleSuperChats: z.number().int().min(1).max(10).default(5),
  readSuperChatsInHindi: z.boolean().default(false),
});

export function parseStreamSettings(settingsJson) {
  return streamSettingsSchema.parse(JSON.parse(settingsJson));
}

export const themeUpdateSchema = z.object({
  themeId: z.string().min(1).max(40),
});

export const superChatPreviewSchema = z.object({
  viewerName: z.string().min(1).max(NAME_MAX_LENGTH).regex(SAFE_TEXT),
  message: z.string().max(MESSAGE_MAX_LENGTH).regex(SAFE_TEXT),
  amountRupees: z.number().int().min(MIN_AMOUNT_RUPEES).max(MAX_AMOUNT_RUPEES),
});

export const createPaymentSchema = superChatPreviewSchema.extend({
  slug: z.string().min(1).max(80),
  soundTipId: z.string().max(40).nullable().optional(),
  superStickerId: z.string().max(40).nullable().optional(),
});

function isAllowedSoundUrl(value) {
  if (value.startsWith("/sounds/")) {
    return !value.includes("\\") && !value.split("/").includes("..");
  }
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

export const soundTipsSchema = z.array(z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().min(1).max(40).regex(SAFE_TEXT),
  audioUrl: z.string().min(1).max(500).refine(isAllowedSoundUrl, "Use an HTTPS audio URL or a local /sounds/... path"),
  priceRupees: z.number().int().min(1).max(100000),
})).max(20).refine((items) => new Set(items.map((item) => item.id)).size === items.length, "Sound ids must be unique");

export const demoSuperChatSchema = z.object({
  amountRupees: z.number().int().min(MIN_AMOUNT_RUPEES).max(MAX_AMOUNT_RUPEES),
  viewerName: z.string().min(1).max(NAME_MAX_LENGTH).regex(SAFE_TEXT).default("Demo Viewer"),
  message: z.string().max(MESSAGE_MAX_LENGTH).regex(SAFE_TEXT).default("This is a demo Super Chat!"),
});
