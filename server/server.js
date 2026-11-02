import "dotenv/config";
import http from "http";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { Server as SocketIOServer } from "socket.io";

import { db } from "./lib/db.js";
import { attachStreamer, attachSupporter } from "./lib/auth.js";
import { RT_EVENTS, streamRoom } from "./lib/realtime/events.js";
import { setIO } from "./lib/realtime/emit.js";
import { getEffectiveStreamSettings, resolveActiveTheme, getThemeEntitlementExpiry } from "./lib/entitlements.js";

import authRoutes from "./routes/auth.js";
import streamRoutes from "./routes/streams.js";
import superChatRoutes from "./routes/superchats.js";
import paymentRoutes from "./routes/payments.js";
import demoRoutes from "./routes/demo.js";
import supporterRoutes from "./routes/supporters.js";
import passwordResetRoutes from "./routes/passwordReset.js";
import adminRoutes from "./routes/admin.js";
import entitlementRoutes from "./routes/entitlements.js";

const app = express();
const PORT = Number(process.env.PORT || 4000);
const APP_BASE_URL = process.env.APP_BASE_URL || "http://localhost:5173";

app.use(cors({ origin: APP_BASE_URL, credentials: true }));
app.use(cookieParser());
// Capture the raw request body alongside the parsed one — the payment
// webhook route needs the exact raw bytes to verify an HMAC signature;
// re-serializing the parsed JSON would not reliably reproduce the same
// bytes the sender signed.
app.use(
  express.json({
    verify: (req, _res, buf) => {
      req.rawBody = buf.toString("utf8");
    },
  }),
);
app.use(attachStreamer);
app.use(attachSupporter);

// Basic security headers (a lightweight stand-in for `helmet`, kept
// dependency-free).
app.use((_req, res, next) => {
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

app.use("/api/auth", authRoutes);
app.use("/api/password-reset", passwordResetRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/entitlements", entitlementRoutes);
app.use("/api/supporters", supporterRoutes);
app.use("/api/streams", streamRoutes);
app.use("/api/superchats", superChatRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/demo", demoRoutes);

app.get("/api/health", (_req, res) => res.json({ ok: true }));

const httpServer = http.createServer(app);
const io = new SocketIOServer(httpServer, {
  path: "/socket.io",
  cors: { origin: APP_BASE_URL, credentials: true },
});
setIO(io);

io.on("connection", (socket) => {
  // A client joins exactly one stream room at a time (dashboard or
  // viewer page), so events for other live streams never reach it.
  socket.on(RT_EVENTS.JOIN_STREAM, async (streamId) => {
    if (typeof streamId !== "string" || !streamId) return;

    for (const room of socket.rooms) {
      if (room.startsWith("stream:") && room !== streamRoom(streamId)) socket.leave(room);
    }
    socket.join(streamRoom(streamId));

    // Every join (first connect, reconnect after a drop, or a plain page
    // refresh) gets a full state snapshot — this is what makes
    // reconnect/refresh behave correctly instead of relying on having
    // caught every prior broadcast.
    try {
      const stream = await db.stream.findUnique({ where: { id: streamId } });
      if (!stream) return;

      const now = new Date();
      const active = await db.superChat.findMany({
        where: { streamId, isDeleted: false, expiresAt: { gt: now } },
        orderBy: { createdAt: "asc" },
      });

      socket.emit(RT_EVENTS.SYNC_STATE, {
        streamId,
        activeThemeId: await resolveActiveTheme(stream),
        themeExpiresAt: (await getThemeEntitlementExpiry(stream.streamerId, stream.activeThemeId))?.toISOString() || null,
        status: stream.status,
        settings: await getEffectiveStreamSettings(stream),
        activeSuperChats: active.map((sc) => ({
          id: sc.id,
          viewerName: sc.viewerName,
          message: sc.message,
          amountRupees: sc.amountRupees,
          tierId: sc.tierId,
          tierLabel: sc.tierLabel,
          tierColor: sc.tierColor,
          durationSeconds: sc.durationSeconds,
          messageDurationSeconds: sc.messageDurationSeconds ?? 5,
          animationIntensity: sc.animationIntensity,
          soundTipName: sc.soundTipName || null,
          soundTipAudioUrl: sc.soundTipAudioUrl || null,
          superStickerName: sc.superStickerName || null,
          superStickerEmoji: sc.superStickerEmoji || null,
          supporterUniqueId: sc.supporterUniqueId || null,
          monthlyRank: sc.monthlyRank || null,
          isDemo: sc.isDemo,
          createdAt: sc.createdAt.toISOString(),
          expiresAt: sc.expiresAt.toISOString(),
        })),
      });
    } catch (err) {
      console.error("sync:state failed", err);
    }
  });
});

httpServer.listen(PORT, () => {
  console.log(`> SuperHype API + realtime server on http://localhost:${PORT}`);
});
