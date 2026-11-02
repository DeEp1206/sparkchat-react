import crypto from "crypto";
import { Router } from "express";
import { db } from "../lib/db.js";
import { createPaymentSchema } from "../lib/validation.js";
import { getPaymentProvider, isYoupiConfigured } from "../lib/payments/index.js";
import { setMockOrderStatus, signMockWebhook } from "../lib/payments/mockProvider.js";
import { finalizeVerifiedPayment } from "../lib/payments/finalize.js";
import { finalizeFeatureOrder } from "../lib/payments/finalizeFeatureOrder.js";
import { resolveTier, parseTierConfig } from "../lib/tiers.js";
import { rateLimitMiddleware } from "../lib/rateLimit.js";

const router = Router();

// POST /api/payments/create — supporter session identifies the account for leaderboards.
router.post("/create", rateLimitMiddleware("payment-create", { max: 15 }), async (req, res) => {
  if (!req.supporter) return res.status(401).json({ error: "Sign in with a supporter account before sending support." });
  const parsed = createPaymentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid input", details: parsed.error.flatten() });
  const { slug, soundTipId, superStickerId, ...preview } = parsed.data;

  const stream = await db.stream.findUnique({ where: { slug } });
  if (!stream) return res.status(404).json({ error: "Stream not found" });
  if (stream.status !== "LIVE") {
    return res.status(409).json({ error: "This stream is not live and is no longer accepting Super Chats." });
  }

  const settings = JSON.parse(stream.settings);
  if (preview.message.length > settings.maxMessageLength) {
    return res.status(400).json({ error: `Message exceeds this stream's ${settings.maxMessageLength}-character limit.` });
  }

  if (soundTipId && !settings.soundEnabled) {
    return res.status(400).json({ error: "Sound tips are turned off for this stream." });
  }
  const tiers = parseTierConfig(stream.tierConfig);
  const soundTips = JSON.parse(stream.soundTips || "[]");
  const soundTip = soundTipId ? soundTips.find((item) => item.id === soundTipId) : null;
  if (soundTipId && !soundTip) return res.status(400).json({ error: "That sound tip is no longer available. Refresh and try again." });
  const streamer = await db.streamer.findUnique({ where: { id: stream.streamerId }, select: { superStickers: true } });
  const superStickers = JSON.parse(streamer?.superStickers || "[]");
  const superSticker = superStickerId ? superStickers.find((item) => item.id === superStickerId) : null;
  if (superStickerId && !superSticker) return res.status(400).json({ error: "That Super Sticker is no longer available. Refresh and try again." });
  if (superSticker && soundTip) return res.status(400).json({ error: "A Super Sticker and a sound tip cannot be combined in the same order." });
  const totalAmount = superSticker ? superSticker.priceRupees : preview.amountRupees + (soundTip?.priceRupees || 0);
  if (totalAmount > 100000) return res.status(400).json({ error: "Total payment cannot exceed ₹100,000." });
  const tier = resolveTier(totalAmount, tiers);
  const idempotencyKey = crypto.randomUUID();
  const streamSettings = JSON.parse(stream.settings);
  const provider = getPaymentProvider(streamSettings.paymentProvider === "youpi" ? "youpi" : undefined);
  if (provider.id === "youpi" && !isYoupiConfigured()) {
    return res.status(503).json({ error: "YouPI-PG is not configured on the SparkChat server yet." });
  }

  let order;
  try {
    order = await provider.createOrder({
      amountRupees: totalAmount,
      streamId: stream.id,
      viewerName: req.supporter.displayName,
      message: preview.message,
      idempotencyKey,
    });
  } catch (error) {
    return res.status(503).json({ error: error?.message || "Could not initialize the selected payment provider." });
  }

  const payment = await db.payment.create({
    data: {
      streamId: stream.id,
      provider: provider.id,
      providerOrderId: order.providerOrderId,
      idempotencyKey,
      amountRupees: totalAmount,
      viewerName: req.supporter.displayName,
      message: preview.message,
      soundTipId: soundTip?.id || null,
      soundTipName: soundTip?.name || null,
      soundTipAudioUrl: soundTip?.audioUrl || null,
      superStickerId: superSticker?.id || null,
      superStickerName: superSticker?.name || null,
      superStickerEmoji: superSticker?.emoji || null,
      superStickerAnimated: superSticker?.animated || false,
      supporterId: req.supporter.id,
      status: "CREATED",
    },
  });

  res.json({
    paymentId: payment.id,
    providerOrderId: order.providerOrderId,
    clientPayload: order.clientPayload,
    preview: { tierId: tier.id, tierLabel: tier.label, tierColor: tier.color, durationSeconds: tier.durationSeconds, messageDurationSeconds: tier.messageDurationSeconds },
  });
});

// POST /api/payments/mock-confirm — dev/demo only. Simulates a gateway
// callback by signing a payload and posting it to the SAME webhook route
// a real gateway would hit, rather than creating a SuperChat directly.
router.post("/mock-confirm", rateLimitMiddleware("mock-confirm", { max: 30 }), async (req, res) => {
  if (process.env.NODE_ENV === "production") return res.status(404).json({ error: "Not found" });
  const { providerOrderId, outcome } = req.body || {};
  if (!providerOrderId) return res.status(400).json({ error: "providerOrderId required" });

  const payment = await db.payment.findUnique({ where: { providerOrderId } });
  const featureOrder = payment ? null : await db.featureOrder.findUnique({ where: { providerOrderId } });
  if (!payment && !featureOrder) return res.status(404).json({ error: "Order not found" });
  if ((payment || featureOrder).provider !== "mock") return res.status(403).json({ error: "Simulation is only available for SparkChat demo payments." });

  const status = outcome === "fail" ? "failed" : "paid";
  setMockOrderStatus(providerOrderId, status);

  const payload = { providerOrderId, status };
  const signature = signMockWebhook(payload);

  const webhookRes = await fetch(`http://127.0.0.1:${process.env.PORT || 4000}/api/payments/webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-mock-signature": signature },
    body: JSON.stringify(payload),
  });
  const result = await webhookRes.json();
  res.status(webhookRes.status).json(result);
});

router.get("/:providerOrderId/status", async (req, res) => {
  if (!req.supporter) return res.status(401).json({ error: "Sign in to check your payment." });
  const payment = await db.payment.findUnique({ where: { providerOrderId: req.params.providerOrderId } });
  if (!payment || payment.supporterId !== req.supporter.id) return res.status(404).json({ error: "Payment not found." });
  res.json({ status: payment.status.toLowerCase() });
});

// POST /api/payments/webhook — the ONE entry point into SuperChat creation,
// regardless of which provider is configured. Real gateways (and the mock
// confirm route above) both post here.
router.post("/webhook", async (req, res) => {
  const rawBody = req.rawBody; // captured by express.json's verify hook, see server.js
  let body;
  try { body = JSON.parse(rawBody || "{}"); } catch { return res.status(400).json({ error: "Invalid webhook body." }); }
  const providerOrderId = body.providerOrderId || body.orderId || body?.payload?.payment?.entity?.order_id;
  if (!providerOrderId) return res.status(400).json({ error: "Payment order id missing." });
  const payment = await db.payment.findUnique({ where: { providerOrderId } });
  const featureOrder = payment ? null : await db.featureOrder.findUnique({ where: { providerOrderId } });
  const order = payment || featureOrder;
  if (!order) return res.status(404).json({ error: "Payment not found." });
  const provider = getPaymentProvider(order.provider);
  const signatureHeader = provider.id === "mock"
    ? req.headers["x-mock-signature"]
    : provider.id === "youpi" ? req.headers["x-gateway-signature"] : req.headers["x-razorpay-signature"];

  const verified = provider.verifyWebhookSignature(rawBody, signatureHeader, req.headers);
  if (!verified) return res.status(401).json({ error: "Invalid webhook signature" });
  if (verified.providerOrderId !== order.providerOrderId) return res.status(400).json({ error: "Webhook order id mismatch." });
  if (provider.id === "youpi" && verified.amountPaise !== order.amountRupees * 100) {
    return res.status(400).json({ error: "Webhook amount does not match the SparkChat order." });
  }

  if (verified.status === "failed") {
    const model = featureOrder ? db.featureOrder : db.payment;
    await model.updateMany({
      where: { providerOrderId: verified.providerOrderId, status: { in: ["CREATED", "PENDING"] } },
      data: { status: "FAILED" },
    });
    return res.json({ ok: true, status: "failed" });
  }

  if (featureOrder) {
    const result = await finalizeFeatureOrder(verified.providerOrderId, provider.id === "youpi" ? "paid" : undefined);
    return res.json({ ok: true, status: result.status, expiresAt: result.expiresAt || null });
  }

  const result = await finalizeVerifiedPayment(verified.providerOrderId, provider.id === "youpi" ? "paid" : undefined);
  if (result.status === "not_found") return res.json({ ok: true });
  res.json({ ok: true, status: result.status, superChat: result.superChat });
});

export default router;
