import { Router } from "express";
import { timingSafeEqual } from "node:crypto";
import { db } from "../lib/db.js";
import { hashPassword, signSession, verifySession } from "../lib/auth.js";
import { rateLimitMiddleware } from "../lib/rateLimit.js";

const router = Router();
const ADMIN_COOKIE = "sparkchat_admin_session";
const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict",
  path: "/api/admin",
  maxAge: 1000 * 60 * 60 * 8,
};

function configured() {
  return Boolean(process.env.ADMIN_EMAIL?.trim() && process.env.ADMIN_PASSWORD);
}

function constantTimeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && timingSafeEqual(a, b);
}

function requireAdmin(req, res, next) {
  const session = verifySession(req.cookies?.[ADMIN_COOKIE]);
  if (!session?.isAdmin) return res.status(401).json({ error: "Admin login required" });
  next();
}

router.get("/session", (req, res) => {
  if (!configured()) return res.status(503).json({ configured: false, error: "Admin login is not configured on the server." });
  const session = verifySession(req.cookies?.[ADMIN_COOKIE]);
  res.json({ configured: true, authenticated: Boolean(session?.isAdmin) });
});

router.post("/login", rateLimitMiddleware("admin-login", { max: 5, windowMs: 15 * 60 * 1000 }), (req, res) => {
  if (!configured()) return res.status(503).json({ error: "Admin login is not configured on the server." });
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  if (!constantTimeEqual(email, process.env.ADMIN_EMAIL.trim().toLowerCase()) || !constantTimeEqual(password, process.env.ADMIN_PASSWORD)) {
    return res.status(401).json({ error: "Invalid admin email or password." });
  }
  res.cookie(ADMIN_COOKIE, signSession({ isAdmin: true }), cookieOptions);
  res.json({ ok: true });
});

router.delete("/login", (_req, res) => {
  res.clearCookie(ADMIN_COOKIE, { path: "/api/admin", sameSite: "strict", secure: process.env.NODE_ENV === "production" });
  res.json({ ok: true });
});

router.get("/database", requireAdmin, async (_req, res) => {
  const [streamers, supporters, streams, payments, superChats] = await Promise.all([
    db.streamer.findMany({
      select: { id: true, email: true, displayName: true, uniqueName: true, youtubeUrl: true, verificationStatus: true, verificationCode: true, createdAt: true, _count: { select: { streams: true } } },
      orderBy: { createdAt: "desc" }, take: 500,
    }),
    db.supporter.findMany({
      select: { id: true, email: true, displayName: true, uniqueId: true, createdAt: true, _count: { select: { payments: true, superChats: true } } },
      orderBy: { createdAt: "desc" }, take: 500,
    }),
    db.stream.findMany({
      select: { id: true, title: true, status: true, slug: true, createdAt: true, streamer: { select: { id: true, displayName: true, email: true } }, _count: { select: { superChats: true, payments: true } } },
      orderBy: { createdAt: "desc" }, take: 500,
    }),
    db.payment.findMany({
      select: { id: true, provider: true, providerOrderId: true, amountRupees: true, status: true, viewerName: true, isDemo: true, createdAt: true, stream: { select: { title: true, streamer: { select: { displayName: true } } } }, supporter: { select: { email: true, uniqueId: true } } },
      orderBy: { createdAt: "desc" }, take: 500,
    }),
    db.superChat.findMany({
      select: { id: true, viewerName: true, message: true, amountRupees: true, isDemo: true, isDeleted: true, createdAt: true, stream: { select: { title: true, streamer: { select: { displayName: true } } } }, supporterUniqueId: true },
      orderBy: { createdAt: "desc" }, take: 500,
    }),
  ]);
  res.json({
    counts: { streamers: streamers.length, supporters: supporters.length, streams: streams.length, payments: payments.length, superChats: superChats.length },
    streamers: streamers.map(({ _count, ...account }) => ({ ...account, streamCount: _count.streams })),
    supporters: supporters.map(({ _count, ...account }) => ({ ...account, paymentCount: _count.payments, superChatCount: _count.superChats })),
    streams: streams.map(({ _count, ...stream }) => ({ ...stream, superChatCount: _count.superChats, paymentCount: _count.payments })),
    payments,
    superChats,
  });
});

router.patch("/streamers/:id/verification", requireAdmin, async (req, res) => {
  const status = String(req.body?.status || "");
  if (!["VERIFIED", "REJECTED"].includes(status)) return res.status(400).json({ error: "Choose approve or reject." });
  try {
    const streamer = await db.streamer.update({ where: { id: req.params.id }, data: { verificationStatus: status }, select: { id: true, verificationStatus: true } });
    res.json({ streamer });
  } catch (error) {
    if (error?.code === "P2025") return res.status(404).json({ error: "Streamer not found." });
    throw error;
  }
});

router.patch("/accounts/:type/:id", requireAdmin, async (req, res) => {
  const { type, id } = req.params;
  if (!new Set(["streamer", "supporter"]).has(type)) return res.status(404).json({ error: "Account not found" });
  const body = req.body || {};
  const hasEmail = Object.prototype.hasOwnProperty.call(body, "email");
  const hasPassword = Object.prototype.hasOwnProperty.call(body, "password");
  if (!hasEmail && !hasPassword) return res.status(400).json({ error: "Enter an email or a new password." });

  const email = hasEmail ? String(body.email).trim().toLowerCase() : undefined;
  const password = hasPassword ? String(body.password) : undefined;
  if (hasEmail && (!email || email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    return res.status(400).json({ error: "Enter a valid email address." });
  }
  if (hasPassword && (password.length < 8 || password.length > 128)) {
    return res.status(400).json({ error: "The new password must be 8 to 128 characters." });
  }

  const model = type === "streamer" ? db.streamer : db.supporter;
  try {
    const account = await model.update({
      where: { id },
      data: {
        ...(hasEmail ? { email } : {}),
        ...(hasPassword ? { passwordHash: await hashPassword(password) } : {}),
        sessionVersion: { increment: 1 },
      },
      select: { id: true, email: true, displayName: true, sessionVersion: true },
    });
    res.json({ account: { id: account.id, email: account.email, displayName: account.displayName } });
  } catch (error) {
    if (error?.code === "P2002") return res.status(409).json({ error: "That email is already used by another account." });
    if (error?.code === "P2025") return res.status(404).json({ error: "Account not found" });
    throw error;
  }
});

export default router;
