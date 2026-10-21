import { Router } from "express";
import { db } from "../lib/db.js";
import { requireAuth, assertStreamOwnership } from "../lib/auth.js";
import { demoSuperChatSchema } from "../lib/validation.js";
import { resolveTier, parseTierConfig } from "../lib/tiers.js";
import { emitSuperChatNew } from "../lib/realtime/emit.js";
import { rateLimitMiddleware } from "../lib/rateLimit.js";

const router = Router();

// Demo Super Chats never create a Payment row and are always isDemo=true —
// kept structurally separate from anything a real payment produced so
// analytics/revenue can safely exclude them.
router.post("/:streamId", requireAuth, rateLimitMiddleware("demo", { max: 30 }), async (req, res) => {
  const stream = await assertStreamOwnership(req.params.streamId, req.streamer.id);
  if (!stream) return res.status(404).json({ error: "Not found" });

  const parsed = demoSuperChatSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid input" });

  const tiers = parseTierConfig(stream.tierConfig);
  const tier = resolveTier(parsed.data.amountRupees, tiers);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + tier.durationSeconds * 1000);

  const superChat = await db.superChat.create({
    data: {
      streamId: stream.id,
      viewerName: parsed.data.viewerName,
      message: parsed.data.message,
      amountRupees: parsed.data.amountRupees,
      tierId: tier.id,
      tierLabel: tier.label,
      tierColor: tier.color,
      durationSeconds: tier.durationSeconds,
      messageDurationSeconds: tier.messageDurationSeconds,
      animationIntensity: tier.animationIntensity,
      isDemo: true,
      createdAt: now,
      expiresAt,
    },
  });

  emitSuperChatNew(stream.id, superChat);
  res.json({ superChat });
});

export default router;
