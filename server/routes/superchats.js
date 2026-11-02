import { Router } from "express";
import { db } from "../lib/db.js";
import { requireAuth } from "../lib/auth.js";
import { emitSuperChatDeleted, emitSuperChatReplay } from "../lib/realtime/emit.js";

const router = Router();

router.get("/:streamId", requireAuth, async (req, res) => {
  const stream = await db.stream.findUnique({ where: { id: req.params.streamId } });
  if (!stream || stream.streamerId !== req.streamer.id) return res.status(404).json({ error: "Not found" });

  const take = req.query.take === "all" ? undefined : Math.min(Number(req.query.take) || 50, 200);
  const superChats = await db.superChat.findMany({
    where: { streamId: stream.id },
    orderBy: { createdAt: "desc" },
    ...(take ? { take } : {}),
  });
  res.json({ superChats });
});

router.delete("/id/:superChatId", requireAuth, async (req, res) => {
  const superChat = await db.superChat.findUnique({ where: { id: req.params.superChatId } });
  if (!superChat) return res.status(404).json({ error: "Not found" });

  const stream = await db.stream.findUnique({ where: { id: superChat.streamId } });
  if (!stream || stream.streamerId !== req.streamer.id) return res.status(404).json({ error: "Not found" });

  await db.superChat.update({ where: { id: superChat.id }, data: { isDeleted: true } });
  emitSuperChatDeleted(stream.id, superChat.id);
  res.json({ ok: true });
});

router.post("/id/:superChatId/show", requireAuth, async (req, res) => {
  const superChat = await db.superChat.findUnique({ where: { id: req.params.superChatId } });
  if (!superChat || superChat.isDeleted) return res.status(404).json({ error: "Super Chat not found" });

  const stream = await db.stream.findUnique({ where: { id: superChat.streamId } });
  if (!stream || stream.streamerId !== req.streamer.id) return res.status(404).json({ error: "Super Chat not found" });

  emitSuperChatReplay(stream.id, superChat);
  res.json({ ok: true });
});

export default router;
