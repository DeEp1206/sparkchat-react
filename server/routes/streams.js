import crypto from "crypto";
import { Router } from "express";
import { db } from "../lib/db.js";
import { requireAuth, assertStreamOwnership } from "../lib/auth.js";
import { createStreamSchema, tierConfigSchema, streamSettingsSchema, themeUpdateSchema, soundTipsSchema } from "../lib/validation.js";
import { serializeTierConfig, parseTierConfig, DEFAULT_TIERS } from "../lib/tiers.js";
import { DEFAULT_THEME_ID, THEME_MAP } from "../lib/themeEngine/themes.js";
import { emitThemeChanged, emitTiersUpdated, emitSettingsUpdated, emitStreamEnded } from "../lib/realtime/emit.js";
import { rateLimitMiddleware } from "../lib/rateLimit.js";
import { SUPER_STICKERS } from "../lib/superStickers.js";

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
      settings: JSON.stringify({ soundEnabled: true, animationIntensity: "medium", maxMessageLength: 200 }),
      soundTips: previousSoundPack?.soundTips || "[]",
    },
  });
  res.json({ stream });
});

// ---- Public: viewer bootstrap (must come before the /:streamId owner routes) ----

router.get("/public/:slug", async (req, res) => {
  const stream = await db.stream.findUnique({
    where: { slug: req.params.slug },
    select: { id: true, slug: true, title: true, status: true, activeThemeId: true },
  });
  if (!stream) return res.status(404).json({ error: "Stream not found" });
  res.json({ stream });
});

router.get("/public/:slug/tiers", async (req, res) => {
  const stream = await db.stream.findUnique({
    where: { slug: req.params.slug },
    select: { tierConfig: true, settings: true, soundTips: true, status: true },
  });
  if (!stream) return res.status(404).json({ error: "Stream not found" });
  res.json({ tiers: parseTierConfig(stream.tierConfig), settings: JSON.parse(stream.settings), soundTips: JSON.parse(stream.soundTips || "[]"), superStickers: SUPER_STICKERS, status: stream.status });
});

router.get("/public/:slug/leaderboard/monthly", async (req, res) => {
  const stream = await db.stream.findUnique({ where: { slug: req.params.slug }, select: { streamerId: true } });
  if (!stream) return res.status(404).json({ error: "Stream not found" });
  const streams = await db.stream.findMany({
    where: { streamerId: stream.streamerId },
    select: { id: true },
  });
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const leaders = await db.superChat.groupBy({
    by: ["viewerName"],
    where: { streamId: { in: streams.map((item) => item.id) }, isDemo: false, createdAt: { gte: monthStart } },
    _sum: { amountRupees: true }, _count: { id: true },
    orderBy: { _sum: { amountRupees: "desc" } }, take: 10,
  });
  res.json({ month: monthStart.toISOString(), leaders: leaders.map((entry) => ({ viewerName: entry.viewerName, amountRupees: entry._sum.amountRupees || 0, tips: entry._count.id })) });
});

// ---- Owner-only: single stream detail + actions ----

router.get("/:streamId", requireAuth, async (req, res) => {
  const stream = await assertStreamOwnership(req.params.streamId, req.streamer.id);
  if (!stream) return res.status(404).json({ error: "Not found" });
  res.json({ stream: { ...stream, tierConfig: parseTierConfig(stream.tierConfig), settings: JSON.parse(stream.settings), soundTips: JSON.parse(stream.soundTips || "[]") } });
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

  await db.stream.update({ where: { id: stream.id }, data: { activeThemeId: parsed.data.themeId } });

  // Theme changes during a visible Super Chat: only cards created after
  // this event pick up the new theme — see SuperChatCard's mount-time
  // theme snapshot on the client.
  emitThemeChanged(stream.id, parsed.data.themeId);
  res.json({ ok: true, themeId: parsed.data.themeId });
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

  await db.stream.update({ where: { id: stream.id }, data: { settings: JSON.stringify(parsed.data) } });
  emitSettingsUpdated(stream.id, parsed.data);
  res.json({ ok: true, settings: parsed.data });
});

export default router;
