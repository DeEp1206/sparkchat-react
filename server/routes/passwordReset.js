import { createHash, randomBytes } from "node:crypto";
import { Router } from "express";
import { db } from "../lib/db.js";
import { hashPassword } from "../lib/auth.js";
import { passwordResetCompleteSchema, passwordResetRequestSchema } from "../lib/validation.js";
import { rateLimitMiddleware } from "../lib/rateLimit.js";
import { hasMailConfig, sendPasswordResetEmail } from "../lib/mailer.js";

const router = Router();
const TOKEN_TTL_MS = 30 * 60 * 1000;
const GENERIC_RESPONSE = { message: "If an account exists for that email, a password reset link will be sent." };

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function makeResetUrl(token, accountType) {
  const baseUrl = process.env.APP_BASE_URL || "http://localhost:5173";
  const url = new URL("/forgot-password", baseUrl);
  url.searchParams.set("type", accountType);
  url.searchParams.set("token", token);
  return url.toString();
}

router.post("/request", rateLimitMiddleware("password-reset-request", { max: 5, windowMs: 15 * 60 * 1000 }), async (req, res) => {
  const parsed = passwordResetRequestSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter a valid email address." });

  const { accountType } = parsed.data;
  const email = parsed.data.email.trim();
  const account = accountType === "streamer"
    ? await db.streamer.findUnique({ where: { email } })
    : await db.supporter.findUnique({ where: { email: email.toLowerCase() } });

  if (!account) return res.json(GENERIC_RESPONSE);

  const token = randomBytes(32).toString("hex");
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + TOKEN_TTL_MS);

  try {
    await db.passwordResetToken.deleteMany({ where: { OR: [{ expiresAt: { lte: new Date() } }, { accountType, accountId: account.id }] } });
    await db.passwordResetToken.create({ data: { accountType, accountId: account.id, tokenHash, expiresAt } });
    const resetUrl = makeResetUrl(token, accountType);

    if (hasMailConfig()) {
      await sendPasswordResetEmail({ to: account.email, resetUrl });
    } else if (process.env.NODE_ENV !== "production") {
      // Local development only: keep the token out of the HTTP response so
      // a public tunnel cannot expose a reset link to a remote requester.
      console.info(`[Password reset] Local-only link for ${accountType}: ${resetUrl}`);
    } else {
      await db.passwordResetToken.deleteMany({ where: { tokenHash } });
      console.error("Password reset requested, but SMTP is not configured.");
    }
  } catch (error) {
    await db.passwordResetToken.deleteMany({ where: { tokenHash } }).catch(() => {});
    console.error("Could not deliver SuperHype password reset email:", error.message);
  }

  res.json(GENERIC_RESPONSE);
});

router.post("/complete", rateLimitMiddleware("password-reset-complete", { max: 10, windowMs: 15 * 60 * 1000 }), async (req, res) => {
  const parsed = passwordResetCompleteSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "The reset link or new password is invalid." });

  const { token, accountType, password } = parsed.data;
  const tokenHash = hashToken(token);
  const now = new Date();
  const passwordHash = await hashPassword(password);

  try {
    const completed = await db.$transaction(async (tx) => {
      const reset = await tx.passwordResetToken.findUnique({ where: { tokenHash } });
      if (!reset || reset.accountType !== accountType || reset.expiresAt <= now) return false;

      const claimed = await tx.passwordResetToken.deleteMany({
        where: { id: reset.id, tokenHash, accountType, expiresAt: { gt: now } },
      });
      if (claimed.count !== 1) return false;

      if (accountType === "streamer") {
        await tx.streamer.update({ where: { id: reset.accountId }, data: { passwordHash, sessionVersion: { increment: 1 } } });
      } else {
        await tx.supporter.update({ where: { id: reset.accountId }, data: { passwordHash, sessionVersion: { increment: 1 } } });
      }
      await tx.passwordResetToken.deleteMany({ where: { accountType, accountId: reset.accountId } });
      return true;
    });

    if (!completed) return res.status(400).json({ error: "This reset link is invalid or expired. Request a new one." });
    res.json({ ok: true, message: "Password updated. Please log in with your new password." });
  } catch (error) {
    console.error("Could not complete SuperHype password reset:", error.message);
    res.status(400).json({ error: "This reset link is invalid or expired. Request a new one." });
  }
});

export default router;
