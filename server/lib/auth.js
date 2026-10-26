import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { db } from "./db.js";

const JWT_SECRET = process.env.JWT_SECRET || "dev-only-insecure-secret";
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";

if (process.env.NODE_ENV === "production" && !process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET must be set in production");
}

export const SESSION_COOKIE = "sparkchat_session";
export const SUPPORTER_SESSION_COOKIE = "sparkchat_supporter_session";

export function hashPassword(password) {
  return bcrypt.hash(password, 12);
}

export function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

export function signSession(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

export function verifySession(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
}

/**
 * Express middleware: resolves the authenticated streamer from the session
 * cookie and attaches it as req.streamer. Does NOT itself reject the
 * request — routes that require auth check `req.streamer` and 401 if it's
 * missing, so this same middleware can sit in front of both public and
 * protected routes.
 */
export async function attachStreamer(req, _res, next) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) return next();
  const session = verifySession(token);
  if (!session) return next();
  req.streamer = await db.streamer.findUnique({ where: { id: session.streamerId } });
  if (req.streamer && (session.sessionVersion ?? 0) !== req.streamer.sessionVersion) req.streamer = null;
  next();
}

export async function attachSupporter(req, _res, next) {
  const token = req.cookies?.[SUPPORTER_SESSION_COOKIE];
  if (!token) return next();
  const session = verifySession(token);
  if (!session?.supporterId) return next();
  req.supporter = await db.supporter.findUnique({ where: { id: session.supporterId } });
  if (req.supporter && (session.sessionVersion ?? 0) !== req.supporter.sessionVersion) req.supporter = null;
  next();
}

export function requireAuth(req, res, next) {
  if (!req.streamer) return res.status(401).json({ error: "Unauthorized" });
  next();
}

/**
 * Asserts the authenticated streamer owns the given stream. Centralizing
 * this is what stops a streamer from editing/ending/moderating a stream
 * they don't own just by guessing an id.
 */
export async function assertStreamOwnership(streamId, streamerId) {
  const stream = await db.stream.findUnique({ where: { id: streamId } });
  if (!stream || stream.streamerId !== streamerId) return null;
  return stream;
}
