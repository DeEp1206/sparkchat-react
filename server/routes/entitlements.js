import crypto from "node:crypto";
import { Router } from "express";
import { db } from "../lib/db.js";
import { getStreamerEntitlements, getFeatureProduct, getFeatureProducts } from "../lib/entitlements.js";
import { getPaymentProvider, isYoupiConfigured } from "../lib/payments/index.js";
import { requireAuth } from "../lib/auth.js";
import { rateLimitMiddleware } from "../lib/rateLimit.js";

const router = Router();

router.get("/", requireAuth, async (req, res) => {
  const [entitlements, recentOrders] = await Promise.all([
    getStreamerEntitlements(req.streamer.id),
    db.featureOrder.findMany({
      where: { streamerId: req.streamer.id },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { productId: true, amountRupees: true, durationMonths: true, status: true, createdAt: true, verifiedAt: true },
    }),
  ]);
  res.json({ entitlements, products: getFeatureProducts(), recentOrders });
});

router.post("/orders", requireAuth, rateLimitMiddleware("feature-order", { max: 10 }), async (req, res) => {
  const product = getFeatureProduct(req.body?.productId);
  if (!product) return res.status(400).json({ error: "Choose a valid feature plan." });

  const provider = getPaymentProvider();
  if (provider.id === "youpi" && !isYoupiConfigured()) {
    return res.status(503).json({ error: "YouPI-PG is not configured on the SparkChat server yet." });
  }
  if (provider.id === "mock" && process.env.NODE_ENV === "production") {
    return res.status(503).json({ error: "A real payment provider must be configured before selling streamer features." });
  }

  const idempotencyKey = crypto.randomUUID();
  let order;
  try {
    order = await provider.createOrder({
      amountRupees: product.amountRupees,
      streamerId: req.streamer.id,
      description: product.name,
      idempotencyKey,
    });
  } catch (error) {
    return res.status(503).json({ error: error?.message || "Could not initialize the selected payment provider." });
  }

  const featureOrder = await db.featureOrder.create({
    data: {
      streamerId: req.streamer.id,
      provider: provider.id,
      providerOrderId: order.providerOrderId,
      idempotencyKey,
      productId: product.productId,
      amountRupees: product.amountRupees,
      durationMonths: product.durationMonths,
    },
  });

  res.status(201).json({
    orderId: featureOrder.id,
    providerOrderId: order.providerOrderId,
    product,
    clientPayload: order.clientPayload,
  });
});

router.get("/orders/:providerOrderId/status", requireAuth, async (req, res) => {
  const order = await db.featureOrder.findFirst({
    where: { providerOrderId: req.params.providerOrderId, streamerId: req.streamer.id },
    select: { status: true, productId: true, verifiedAt: true },
  });
  if (!order) return res.status(404).json({ error: "Feature purchase not found." });
  let entitlement = null;
  if (order.status === "VERIFIED") {
    const product = getFeatureProduct(order.productId);
    if (product) {
      entitlement = await db.streamerEntitlement.findUnique({
        where: { streamerId_featureKey: { streamerId: req.streamer.id, featureKey: product.featureKey } },
        select: { expiresAt: true },
      });
    }
  }
  res.json({ status: order.status.toLowerCase(), expiresAt: entitlement?.expiresAt.toISOString() || null });
});

export default router;
