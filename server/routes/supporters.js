import { Router } from "express";
import { db } from "../lib/db.js";
import { hashPassword, verifyPassword, signSession, SUPPORTER_SESSION_COOKIE } from "../lib/auth.js";
import { supporterRegisterSchema, supporterLoginSchema } from "../lib/validation.js";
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

router.delete("/session", (_req, res) => {
  res.clearCookie(SUPPORTER_SESSION_COOKIE, { path: "/" });
  res.json({ ok: true });
});

export default router;
