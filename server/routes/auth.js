import { Router } from "express";
import { db } from "../lib/db.js";
import { hashPassword, verifyPassword, signSession, SESSION_COOKIE } from "../lib/auth.js";
import { registerSchema, loginSchema } from "../lib/validation.js";
import { rateLimitMiddleware } from "../lib/rateLimit.js";
import { SUPER_STICKERS } from "../lib/superStickers.js";

const router = Router();

const cookieOpts = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
  maxAge: 1000 * 60 * 60 * 24 * 7,
};

router.post("/register", rateLimitMiddleware("register", { max: 10 }), async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid input", details: parsed.error.flatten() });
  const { email, password, displayName } = parsed.data;
  const uniqueName = parsed.data.uniqueName.toLowerCase();

  const existing = await db.streamer.findFirst({ where: { OR: [{ email }, { uniqueName }] } });
  if (existing) return res.status(409).json({ error: existing.email === email ? "An account with that email already exists" : "That streamer ID is already taken" });

  const passwordHash = await hashPassword(password);
  const streamer = await db.streamer.create({ data: { email, passwordHash, displayName, uniqueName, superStickers: JSON.stringify(SUPER_STICKERS) } });

  const token = signSession({ streamerId: streamer.id, email: streamer.email, sessionVersion: streamer.sessionVersion });
  res.cookie(SESSION_COOKIE, token, cookieOpts);
  res.json({ streamer: { id: streamer.id, displayName: streamer.displayName, uniqueName: streamer.uniqueName } });
});

router.post("/login", rateLimitMiddleware("login", { max: 10 }), async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid input" });
  const { email, password } = parsed.data;

  const streamer = await db.streamer.findUnique({ where: { email } });
  // Identical error whether the email doesn't exist or the password is
  // wrong — distinguishing them lets an attacker enumerate valid emails.
  const genericFail = () => res.status(401).json({ error: "Invalid email or password" });

  if (!streamer) return genericFail();
  const valid = await verifyPassword(password, streamer.passwordHash);
  if (!valid) return genericFail();

  const token = signSession({ streamerId: streamer.id, email: streamer.email, sessionVersion: streamer.sessionVersion });
  res.cookie(SESSION_COOKIE, token, cookieOpts);
  res.json({ streamer: { id: streamer.id, displayName: streamer.displayName } });
});

router.delete("/login", (req, res) => {
  res.clearCookie(SESSION_COOKIE, { path: "/" });
  res.json({ ok: true });
});

export default router;
