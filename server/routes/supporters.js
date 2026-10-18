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

async function getStreamMonthlyLeaderboard(streamId, monthStart) {
  const entries = await db.superChat.groupBy({
    by: ["supporterId", "viewerName"],
    where: { streamId, isDemo: false, createdAt: { gte: monthStart } },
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
  return [...combined.values()].sort((a, b) => b.amountRupees - a.amountRupees || a.viewerName.localeCompare(b.viewerName));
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
  res.cookie(SUPPORTER_SESSION_COOKIE, signSession({ supporterId: supporter.id, email }), cookieOpts);
  res.json({ supporter: publicSupporter(supporter) });
});

router.post("/login", rateLimitMiddleware("supporter-login", { max: 10 }), async (req, res) => {
  const parsed = supporterLoginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid email or password" });
  const supporter = await db.supporter.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
  if (!supporter || !(await verifyPassword(parsed.data.password, supporter.passwordHash))) {
    return res.status(401).json({ error: "Invalid email or password" });
  }
  res.cookie(SUPPORTER_SESSION_COOKIE, signSession({ supporterId: supporter.id, email: supporter.email }), cookieOpts);
  res.json({ supporter: publicSupporter(supporter) });
});

router.get("/me", (req, res) => {
  if (!req.supporter) return res.status(401).json({ error: "Not signed in" });
  res.json({ supporter: publicSupporter(req.supporter) });
});

router.patch("/me", async (req, res) => {
  if (!req.supporter) return res.status(401).json({ error: "Not signed in" });
  const parsed = supporterDisplayNameSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter a display name between 2 and 40 characters." });
  const supporter = await db.supporter.update({ where: { id: req.supporter.id }, data: { displayName: parsed.data.displayName } });
  res.json({ supporter: publicSupporter(supporter) });
});

// Public creator directory for the signed-in supporter home. Each stream keeps
// its own monthly leaderboard so archived stream records never combine totals.
router.get("/creators", async (req, res) => {
  if (!req.supporter) return res.status(401).json({ error: "Not signed in" });

  const creators = await db.streamer.findMany({
    where: { streams: { some: {} } },
    select: {
      id: true,
      displayName: true,
      instagramHandle: true,
      youtubeUrl: true,
      discordUrl: true,
      streams: { select: { id: true, slug: true, title: true, status: true, createdAt: true }, orderBy: { createdAt: "desc" } },
    },
    orderBy: { displayName: "asc" },
  });

  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
  const result = await Promise.all(creators.map(async (creator) => {
    return {
      id: creator.id,
      displayName: creator.displayName,
      socialLinks: { instagramHandle: creator.instagramHandle, youtubeUrl: creator.youtubeUrl, discordUrl: creator.discordUrl },
      streams: await Promise.all(creator.streams.map(async (stream) => ({
        ...stream,
        month: monthStart.toISOString(),
        leaders: await getStreamMonthlyLeaderboard(stream.id, monthStart),
      }))),
    };
  }));

  res.json({ creators: result });
});

router.delete("/session", (_req, res) => {
  res.clearCookie(SUPPORTER_SESSION_COOKIE, { path: "/" });
  res.json({ ok: true });
});

export default router;
