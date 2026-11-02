import { db } from "../db.js";
import { getFeatureProduct, addMonthsClamped, getThemeEntitlementExpiry } from "../entitlements.js";
import { emitThemeChanged } from "../realtime/emit.js";
import { getPaymentProvider } from "./index.js";

export async function finalizeFeatureOrder(providerOrderId, trustedStatus = null) {
  const order = await db.featureOrder.findUnique({ where: { providerOrderId } });
  if (!order) return { status: "not_found" };
  if (order.status === "VERIFIED") return { status: "already_processed" };

  const status = trustedStatus || await getPaymentProvider(order.provider).verifyOrder(providerOrderId);
  if (status !== "paid") {
    const nextStatus = status === "failed" ? "FAILED" : "PENDING";
    await db.featureOrder.updateMany({
      where: { id: order.id, status: { in: ["CREATED", "PENDING"] } },
      data: { status: nextStatus },
    });
    return { status: nextStatus.toLowerCase() };
  }

  const product = getFeatureProduct(order.productId);
  if (!product) return { status: "invalid_product" };
  const now = new Date();
  const result = await db.$transaction(async (tx) => {
    const claimed = await tx.featureOrder.updateMany({
      where: { id: order.id, status: { in: ["CREATED", "PENDING"] } },
      data: { status: "VERIFIED", verifiedAt: now },
    });
    if (!claimed.count) return { status: "already_processed" };

    const previous = await tx.streamerEntitlement.findUnique({
      where: { streamerId_featureKey: { streamerId: order.streamerId, featureKey: product.featureKey } },
    });
    const startsAt = previous && previous.expiresAt > now ? previous.expiresAt : now;
    const expiresAt = addMonthsClamped(startsAt, order.durationMonths);
    await tx.streamerEntitlement.upsert({
      where: { streamerId_featureKey: { streamerId: order.streamerId, featureKey: product.featureKey } },
      update: { expiresAt },
      create: { streamerId: order.streamerId, featureKey: product.featureKey, expiresAt },
    });
    return { status: "created", expiresAt };
  });
  if (result.status === "created" && (product.kind === "theme" || product.kind === "bundle")) {
    const streams = await db.stream.findMany({ where: { streamerId: order.streamerId }, select: { id: true, activeThemeId: true } });
    await Promise.all(streams.map(async (stream) => {
      const expiresAt = await getThemeEntitlementExpiry(order.streamerId, stream.activeThemeId);
      emitThemeChanged(stream.id, stream.activeThemeId, expiresAt?.toISOString() || null);
    }));
  }
  return result;
}
