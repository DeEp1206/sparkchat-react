import { Router } from "express";
import { db } from "../lib/db.js";
import { hashPassword, verifyPassword, signSession, SUPPORTER_SESSION_COOKIE } from "../lib/auth.js";
import { supporterRegisterSchema, supporterLoginSchema, supporterDisplayNameSchema } from "../lib/validation.js";
import { rateLimitMiddleware } from "../lib/rateLimit.js";

const router = Router();
const cookieOpts = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
  maxAge: 1000 * 60 * 60 * 24 * 30,
};

function publicSupporter(supporter) {
  return { id: supporter.id, uniqueId: supporter.uniqueId, displayName: supporter.displayName, email: supporter.email };
}

router.post("/register", rateLimitMiddleware("supporter-register", { max: 8 }), async (req, res) => {
  const parsed = supporterRegisterSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid input", details: parsed.error.flatten() });
  const { displayName, password } = parsed.data;
  const email = parsed.data.email.toLowerCase();
  const uniqueId = parsed.data.uniqueId.toLowerCase();
  const existing = await db.supporter.findFirst({ where: { OR: [{ email }, { uniqueId }] } });
  if (existing) {
    return res.status(409).json({ error: existing.email === email ? "An account with this email already exists" : "That supporter ID is already taken" });
  }

  const supporter = await db.supporter.create({ data: { email, uniqueId, displayName, passwordHash: await hashPassword(password) } });
  res.cookie(SUPPORTER_SESSION_COOKIE, signSession({ supporterId: supporter.id, email, sessionVersion: supporter.sessionVersion }), cookieOpts);
  res.json({ supporter: publicSupporter(supporter) });
});
router.post("/login", rateLimitMiddleware("supporter-login", { max: 10 }), async (req, res) => {
  const parsed = supporterLoginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid email or password" });
  const supporter = await db.supporter.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
  if (!supporter || !(await verifyPassword(parsed.data.password, supporter.passwordHash))) {
    return res.status(401).json({ error: "Invalid email or password" });
  }
  res.cookie(SUPPORTER_SESSION_COOKIE, signSession({ supporterId: supporter.id, email: supporter.email, sessionVersion: supporter.sessionVersion }), cookieOpts);
  res.json({ supporter: publicSupporter(supporter) });
});

router.get("/me", (req, res) => {
  if (!req.supporter) return res.status(401).json({ error: "Not signed in" });
  res.json({ supporter: publicSupporter(req.supporter) });
});

router.get("/me/stats", async (req, res) => {
  if (!req.supporter) return res.status(401).json({ error: "Not signed in" });

  // This route is private to the logged-in supporter. It returns only their
  // own verified, non-demo Super Chats and groups them by streamer.
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
  const where = { supporterId: req.supporter.id, isDemo: false, isDeleted: false };
  const monthWhere = { ...where, createdAt: { gte: monthStart } };
  const [totals, monthlyTotals, byStream] = await Promise.all([
    db.superChat.aggregate({ where, _sum: { amountRupees: true }, _count: { id: true } }),
    db.superChat.aggregate({ where: monthWhere, _sum: { amountRupees: true }, _count: { id: true } }),
    db.superChat.groupBy({ by: ["streamId"], where, _sum: { amountRupees: true }, _count: { id: true } }),
  ]);
  const streamIds = byStream.map((item) => item.streamId);
  const streams = streamIds.length ? await db.stream.findMany({
    where: { id: { in: streamIds } },
    select: { id: true, title: true, slug: true, status: true, createdAt: true, streamer: { select: { id: true, displayName: true } } },
  }) : [];
  const streamById = new Map(streams.map((stream) => [stream.id, stream]));
  const byStreamer = new Map();
  const streamBreakdown = [];
  for (const item of byStream) {
    const stream = streamById.get(item.streamId);
    if (!stream) continue;
    streamBreakdown.push({
      streamId: stream.id,
      title: stream.title,
      slug: stream.slug,
      status: stream.status,
      createdAt: stream.createdAt,
      streamerId: stream.streamer.id,
      streamerName: stream.streamer.displayName,
      amountRupees: item._sum.amountRupees || 0,
      superChats: item._count.id,
    });
    const current = byStreamer.get(stream.streamer.id) || { streamerId: stream.streamer.id, displayName: stream.streamer.displayName, amountRupees: 0, superChats: 0 };
    current.amountRupees += item._sum.amountRupees || 0;
    current.superChats += item._count.id;
    byStreamer.set(stream.streamer.id, current);
  }
  const streamerBreakdown = [...byStreamer.values()].sort((a, b) => b.amountRupees - a.amountRupees || a.displayName.localeCompare(b.displayName));
  streamBreakdown.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ stats: {
    totalSpentRupees: totals._sum.amountRupees || 0,
    superChatsSent: totals._count.id,
    thisMonthSpentRupees: monthlyTotals._sum.amountRupees || 0,
    thisMonthSuperChats: monthlyTotals._count.id,
    month: monthStart.toISOString(),
    streamersSupported: streamerBreakdown.length,
    topStreamer: streamerBreakdown[0] || null,
    streamerBreakdown,
    streamBreakdown,
  } });
});

router.patch("/me", async (req, res) => {
  if (!req.supporter) return res.status(401).json({ error: "Not signed in" });
  const parsed = supporterDisplayNameSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter a display name between 2 and 40 characters." });
  const supporter = await db.supporter.update({ where: { id: req.supporter.id }, data: { displayName: parsed.data.displayName } });
  res.json({ supporter: publicSupporter(supporter) });
});

router.get("/leaderboard/monthly", async (_req, res) => {
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const entries = await db.superChat.groupBy({
    by: ["supporterId", "viewerName"],
    where: { isDemo: false, createdAt: { gte: monthStart } },
    _sum: { amountRupees: true },
    _count: { id: true },
  });
  const supporterIds = [...new Set(entries.map((entry) => entry.supporterId).filter(Boolean))];
  const supporters = supporterIds.length
    ? await db.supporter.findMany({ where: { id: { in: supporterIds } }, select: { id: true, displayName: true, uniqueId: true } })
    : [];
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

// Public creator directory and stream archive for the supporter home.
router.get("/creators", async (req, res) => {
  const creators = await db.streamer.findMany({
    where: { streams: { some: {} } },
    select: {
      id: true,
      displayName: true,
      uniqueName: true,
      instagramHandle: true,
      youtubeUrl: true,
      discordUrl: true,
      verificationStatus: true,
      streams: { select: { id: true, slug: true, title: true, status: true, createdAt: true }, orderBy: { createdAt: "desc" } },
    },
    orderBy: { displayName: "asc" },
  });

  const streamIds = creators.flatMap((creator) => creator.streams.map((stream) => stream.id));
  const personalSupportByStream = req.supporter && streamIds.length
    ? await db.superChat.groupBy({
      by: ["streamId"],
      where: { supporterId: req.supporter.id, streamId: { in: streamIds }, isDemo: false, isDeleted: false },
      _sum: { amountRupees: true },
      _count: { id: true },
    })
    : [];
  const supportByStreamId = new Map(personalSupportByStream.map((entry) => [entry.streamId, {
    amountRupees: entry._sum.amountRupees || 0,
    superChats: entry._count.id,
  }]));

  const result = await Promise.all(creators.map(async (creator) => {
    return {
      id: creator.id,
      displayName: creator.displayName,
      uniqueName: creator.uniqueName,
      socialLinks: { instagramHandle: creator.instagramHandle, youtubeUrl: creator.youtubeUrl, discordUrl: creator.discordUrl },
      verified: creator.verificationStatus === "VERIFIED",
      streams: creator.streams.map((stream) => ({
        ...stream,
        ...(req.supporter ? { personalSupport: supportByStreamId.get(stream.id) || { amountRupees: 0, superChats: 0 } } : {}),
      })),
    };
  }));

  res.json({ creators: result });
});

router.get("/creators/:creatorId", async (req, res) => {
  const creator = await db.streamer.findFirst({
    where: { OR: [{ id: req.params.creatorId }, { uniqueName: req.params.creatorId }] },
    select: {
      id: true,
      displayName: true,
      uniqueName: true,
      verificationStatus: true,
      instagramHandle: true,
      youtubeUrl: true,
      discordUrl: true,
      streams: { select: { id: true, slug: true, title: true, status: true, createdAt: true }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!creator || creator.streams.length === 0) return res.status(404).json({ error: "Streamer not found" });

  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const streamIds = creator.streams.map((stream) => stream.id);
  const entries = await db.superChat.groupBy({
    by: ["supporterId", "viewerName"],
    where: { streamId: { in: streamIds }, isDemo: false, isDeleted: false, createdAt: { gte: monthStart } },
    _sum: { amountRupees: true },
    _count: { id: true },
  });
  const supporterIds = [...new Set(entries.map((entry) => entry.supporterId).filter(Boolean))];
  const supporters = supporterIds.length
    ? await db.supporter.findMany({ where: { id: { in: supporterIds } }, select: { id: true, displayName: true, uniqueId: true } })
    : [];
  const supporterById = new Map(supporters.map((supporter) => [supporter.id, supporter]));
  const combined = new Map();
  for (const entry of entries) {
    const key = entry.supporterId || `guest:${entry.viewerName.toLowerCase()}`;
    const current = combined.get(key) || { viewerName: supporterById.get(entry.supporterId)?.displayName || entry.viewerName, uniqueId: supporterById.get(entry.supporterId)?.uniqueId || null, amountRupees: 0, tips: 0 };
    current.amountRupees += entry._sum.amountRupees || 0;
    current.tips += entry._count.id;
    combined.set(key, current);
  }
  const leaders = [...combined.values()].sort((a, b) => b.amountRupees - a.amountRupees || a.viewerName.localeCompare(b.viewerName));
  res.json({ creator: {
    id: creator.id,
    displayName: creator.displayName,
    uniqueName: creator.uniqueName,
    verified: creator.verificationStatus === "VERIFIED",
    socialLinks: { instagramHandle: creator.instagramHandle, youtubeUrl: creator.youtubeUrl, discordUrl: creator.discordUrl },
    streams: creator.streams,
    monthlyLeaderboard: { month: monthStart.toISOString(), leaders },
  } });
});

router.delete("/session", (_req, res) => {
  res.clearCookie(SUPPORTER_SESSION_COOKIE, { path: "/" });
  res.json({ ok: true });
});

export default router;
