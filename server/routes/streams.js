import crypto from "crypto";
import { Router } from "express";
import { db } from "../lib/db.js";
import { requireAuth, assertStreamOwnership } from "../lib/auth.js";
import { createStreamSchema, tierConfigSchema, streamSettingsSchema, themeUpdateSchema, soundTipsSchema, streamerProfileSchema, superStickersSchema } from "../lib/validation.js";
import { serializeTierConfig, parseTierConfig, DEFAULT_TIERS } from "../lib/tiers.js";
import { DEFAULT_THEME_ID, THEME_MAP } from "../lib/themeEngine/themes.js";
import { emitThemeChanged, emitTiersUpdated, emitSettingsUpdated, emitStreamEnded } from "../lib/realtime/emit.js";
import { rateLimitMiddleware } from "../lib/rateLimit.js";
import { isYoupiConfigured } from "../lib/payments/index.js";
import { getEffectiveStreamSettings, getThemeEntitlementExpiry, hasFeatureEntitlement, resolveActiveTheme } from "../lib/entitlements.js";

const router = Router();

function slugify(title) {
  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 30);
  return `${base || "stream"}-${crypto.randomBytes(3).toString("hex")}`;
}

// ---- Owner-only: list / create ----

router.get("/", requireAuth, async (req, res) => {
  const streams = await db.stream.findMany({
    where: { streamerId: req.streamer.id },
    orderBy: { createdAt: "desc" },
    select: { id: true, slug: true, title: true, status: true, createdAt: true },
  });
  res.json({ streams });
});

router.post("/", requireAuth, rateLimitMiddleware("create-stream", { max: 20 }), async (req, res) => {
  const parsed = createStreamSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid input", details: parsed.error.flatten() });

  // Sound tips belong to the streamer, so new streams inherit the pack
  // configured on their most recently-created stream with saved sounds.
  const previousSoundPack = await db.stream.findFirst({
    where: { streamerId: req.streamer.id, soundTips: { not: "[]" } },
    orderBy: { createdAt: "desc" },
    select: { soundTips: true },
  });

  const stream = await db.stream.create({
    data: {
      title: parsed.data.title,
      slug: slugify(parsed.data.title),
      streamerId: req.streamer.id,
      activeThemeId: DEFAULT_THEME_ID,
      tierConfig: serializeTierConfig(DEFAULT_TIERS),
      settings: JSON.stringify({ soundEnabled: true, animationIntensity: "medium", maxMessageLength: 200, maxVisibleSuperChats: 5, paymentProvider: "current", readSuperChatsInHindi: false }),
      soundTips: previousSoundPack?.soundTips || "[]",
    },
  });
  res.json({ stream });
});

// ---- Public: viewer bootstrap (must come before the /:streamId owner routes) ----

router.get("/public/:slug", async (req, res) => {
  const stream = await db.stream.findUnique({
    where: { slug: req.params.slug },
    select: { id: true, slug: true, title: true, status: true, activeThemeId: true, streamerId: true, streamer: { select: { instagramHandle: true, youtubeUrl: true, discordUrl: true } } },
  });
  if (!stream) return res.status(404).json({ error: "Stream not found" });
  const { streamer: creator, streamerId: _streamerId, ...publicStream } = stream;
  res.json({ stream: { ...publicStream, activeThemeId: await resolveActiveTheme(stream), socialLinks: { instagramHandle: creator.instagramHandle, youtubeUrl: creator.youtubeUrl, discordUrl: creator.discordUrl } } });
});

router.get("/public/:slug/tiers", async (req, res) => {
  const stream = await db.stream.findUnique({
    where: { slug: req.params.slug },
    select: { tierConfig: true, settings: true, soundTips: true, status: true, streamerId: true },
  });
  if (!stream) return res.status(404).json({ error: "Stream not found" });
  const streamer = await db.streamer.findUnique({ where: { id: stream.streamerId }, select: { superStickers: true } });
  const settings = await getEffectiveStreamSettings(stream);
  res.json({ tiers: parseTierConfig(stream.tierConfig), settings, soundTips: settings.soundEnabled ? JSON.parse(stream.soundTips || "[]") : [], superStickers: JSON.parse(streamer?.superStickers || "[]"), status: stream.status });
});

router.get("/public/:slug/leaderboard/monthly", async (req, res) => {
  const stream = await db.stream.findUnique({ where: { slug: req.params.slug }, select: { id: true } });
  if (!stream) return res.status(404).json({ error: "Stream not found" });
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const entries = await db.superChat.groupBy({
    by: ["supporterId", "viewerName"],
    where: { streamId: stream.id, isDemo: false, createdAt: { gte: monthStart } },
    _sum: { amountRupees: true }, _count: { id: true },
  });
  const supporterIds = [...new Set(entries.map((entry) => entry.supporterId).filter(Boolean))];
  const supporters = await db.supporter.findMany({ where: { id: { in: supporterIds } }, select: { id: true, displayName: true, uniqueId: true } });
  const supporterById = new Map(supporters.map((supporter) => [supporter.id, supporter]));
  const combined = new Map();
  for (const entry of entries) {
    const key = entry.supporterId || `guest:${entry.viewerName.toLowerCase()}`;
    const current = combined.get(key) || {
      viewerName: supporterById.get(entry.supporterId)?.displayName || entry.viewerName,
      uniqueId: supporterById.get(entry.supporterId)?.uniqueId || null,
      amountRupees: 0,
      tips: 0,
    };
    current.amountRupees += entry._sum.amountRupees || 0;
    current.tips += entry._count.id;
    combined.set(key, current);
  }
  const leaders = [...combined.values()].sort((a, b) => b.amountRupees - a.amountRupees || a.viewerName.localeCompare(b.viewerName));
  res.json({ month: monthStart.toISOString(), leaders });
});

// Streamer-level verification setup, available before or after the first stream.
router.get("/profile", requireAuth, async (req, res) => {
  const profile = await db.streamer.findUnique({ where: { id: req.streamer.id }, select: { instagramHandle: true, youtubeUrl: true, discordUrl: true, verificationStatus: true, verificationCode: true } });
  res.json({ profile });
});

router.patch("/profile", requireAuth, async (req, res) => {
  const parsed = streamerProfileSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid profile links", details: parsed.error.flatten() });
  const current = await db.streamer.findUnique({ where: { id: req.streamer.id }, select: { youtubeUrl: true, verificationStatus: true } });
  const youtubeChanged = current.youtubeUrl !== parsed.data.youtubeUrl;
  const profile = await db.streamer.update({ where: { id: req.streamer.id }, data: { ...parsed.data, ...(youtubeChanged && current.verificationStatus !== "NOT_REQUESTED" ? { verificationStatus: "NOT_REQUESTED", verificationCode: null } : {}) }, select: { instagramHandle: true, youtubeUrl: true, discordUrl: true, verificationStatus: true, verificationCode: true } });
  res.json({ profile });
});

router.post("/verification", requireAuth, async (req, res) => {
  const streamer = await db.streamer.findUnique({ where: { id: req.streamer.id }, select: { youtubeUrl: true, verificationStatus: true } });
  if (!streamer.youtubeUrl) return res.status(400).json({ error: "Add and save your YouTube channel link first." });
  try {
    const host = new URL(streamer.youtubeUrl).hostname.toLowerCase();
    if (host !== "youtube.com" && !host.endsWith(".youtube.com")) return res.status(400).json({ error: "Enter a YouTube channel link." });
  } catch { return res.status(400).json({ error: "Enter a valid YouTube channel link." }); }
  if (streamer.verificationStatus === "VERIFIED") return res.status(409).json({ error: "Your channel is already verified." });
  const verificationCode = "SUPERHYPE-" + crypto.randomBytes(4).toString("hex").toUpperCase();
  await db.streamer.update({ where: { id: req.streamer.id }, data: { verificationStatus: "PENDING", verificationCode } });
  res.json({ verificationStatus: "PENDING", verificationCode });
});

// ---- Owner-only: single stream detail + actions ----

router.get("/:streamId", requireAuth, async (req, res) => {
  const stream = await assertStreamOwnership(req.params.streamId, req.streamer.id);
  if (!stream) return res.status(404).json({ error: "Not found" });
  const streamer = await db.streamer.findUnique({ where: { id: req.streamer.id }, select: { instagramHandle: true, youtubeUrl: true, discordUrl: true, superStickers: true } });
  const activeThemeId = await resolveActiveTheme(stream);
  res.json({ stream: { ...stream, activeThemeId, tierConfig: parseTierConfig(stream.tierConfig), settings: await getEffectiveStreamSettings(stream), soundTips: JSON.parse(stream.soundTips || "[]"), socialLinks: { instagramHandle: streamer.instagramHandle, youtubeUrl: streamer.youtubeUrl, discordUrl: streamer.discordUrl }, superStickers: JSON.parse(streamer.superStickers || "[]"), paymentProviders: { youpiAvailable: isYoupiConfigured() } } });
});

router.patch("/:streamId/profile", requireAuth, async (req, res) => {
  const stream = await assertStreamOwnership(req.params.streamId, req.streamer.id);
  if (!stream) return res.status(404).json({ error: "Not found" });
  const parsed = streamerProfileSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid profile links", details: parsed.error.flatten() });
  await db.streamer.update({ where: { id: req.streamer.id }, data: parsed.data });
  res.json({ socialLinks: parsed.data });
});

router.patch("/:streamId/super-stickers", requireAuth, async (req, res) => {
  const stream = await assertStreamOwnership(req.params.streamId, req.streamer.id);
  if (!stream) return res.status(404).json({ error: "Not found" });
  const parsed = superStickersSchema.safeParse(req.body?.superStickers);
  if (!parsed.success) return res.status(400).json({ error: "Invalid sticker configuration", details: parsed.error.flatten() });
  await db.streamer.update({ where: { id: req.streamer.id }, data: { superStickers: JSON.stringify(parsed.data) } });
  res.json({ superStickers: parsed.data });
});

router.patch("/:streamId/sound-tips", requireAuth, async (req, res) => {
  const stream = await assertStreamOwnership(req.params.streamId, req.streamer.id);
  if (!stream) return res.status(404).json({ error: "Not found" });
  const parsed = soundTipsSchema.safeParse(req.body?.soundTips);
  if (!parsed.success) return res.status(400).json({ error: "Invalid sound tip configuration", details: parsed.error.flatten() });
  await db.stream.updateMany({
    where: { streamerId: req.streamer.id },
    data: { soundTips: JSON.stringify(parsed.data) },
  });
  res.json({ ok: true, soundTips: parsed.data });
});

router.patch("/:streamId", requireAuth, async (req, res) => {
  const stream = await assertStreamOwnership(req.params.streamId, req.streamer.id);
  if (!stream) return res.status(404).json({ error: "Not found" });

  // The only supported PATCH action is ending a stream. If a payment is
  // mid-flight when this happens, verification still succeeds (money was
  // taken) — see finalize.js, which only skips the realtime broadcast for
  // an ended stream, not the SuperChat record itself.
  if (req.body?.action === "end") {
    const updated = await db.stream.update({ where: { id: stream.id }, data: { status: "ENDED", endedAt: new Date() } });
    emitStreamEnded(stream.id);
    return res.json({ stream: updated });
  }
  res.status(400).json({ error: "Unsupported action" });
});

router.patch("/:streamId/theme", requireAuth, async (req, res) => {
  const stream = await assertStreamOwnership(req.params.streamId, req.streamer.id);
  if (!stream) return res.status(404).json({ error: "Not found" });

  const parsed = themeUpdateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid input" });
  if (!THEME_MAP[parsed.data.themeId]) return res.status(400).json({ error: "Unknown theme id" });
  if (!await hasFeatureEntitlement(req.streamer.id, `theme:${parsed.data.themeId}`)) {
    return res.status(403).json({ error: "Unlock this theme or the all-features plan to use it.", code: "FEATURE_LOCKED", productId: `theme:${parsed.data.themeId}` });
  }

  await db.stream.update({ where: { id: stream.id }, data: { activeThemeId: parsed.data.themeId } });

  // Theme changes during a visible Super Chat: only cards created after
  // this event pick up the new theme — see SuperChatCard's mount-time
  // theme snapshot on the client.
  const expiresAt = await getThemeEntitlementExpiry(req.streamer.id, parsed.data.themeId);
  emitThemeChanged(stream.id, parsed.data.themeId, expiresAt?.toISOString() || null);
  res.json({ ok: true, themeId: parsed.data.themeId, expiresAt: expiresAt?.toISOString() || null });
});

router.patch("/:streamId/tiers", requireAuth, async (req, res) => {
  const stream = await assertStreamOwnership(req.params.streamId, req.streamer.id);
  if (!stream) return res.status(404).json({ error: "Not found" });

  const parsed = tierConfigSchema.safeParse(req.body?.tiers);
  if (!parsed.success) return res.status(400).json({ error: "Invalid tier configuration", details: parsed.error.flatten() });

  await db.stream.update({ where: { id: stream.id }, data: { tierConfig: JSON.stringify(parsed.data) } });
  // Existing SuperChats already snapshot their tier/color/duration at
  // creation time, so this never rewrites history — only future ones.
  emitTiersUpdated(stream.id, parsed.data);
  res.json({ ok: true, tiers: parsed.data });
});

router.patch("/:streamId/settings", requireAuth, async (req, res) => {
  const stream = await assertStreamOwnership(req.params.streamId, req.streamer.id);
  if (!stream) return res.status(404).json({ error: "Not found" });

  const parsed = streamSettingsSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid input" });
  if (parsed.data.readSuperChatsInHindi && !await hasFeatureEntitlement(req.streamer.id, "superchat_reader")) {
    return res.status(403).json({ error: "Unlock the Super Chat reader or the all-features plan to use it.", code: "FEATURE_LOCKED", productId: "superchat_reader" });
  }

  const updated = await db.stream.update({ where: { id: stream.id }, data: { settings: JSON.stringify(parsed.data) } });
  const settings = await getEffectiveStreamSettings(updated);
  emitSettingsUpdated(stream.id, settings);
  res.json({ ok: true, settings });
});

export default router;
