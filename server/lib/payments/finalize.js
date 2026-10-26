import { db } from "../db.js";
import { getPaymentProvider } from "./index.js";
import { resolveTier, parseTierConfig } from "../tiers.js";
import { emitSuperChatNew } from "../realtime/emit.js";
import { hasMailConfig, sendPaymentReceiptEmail } from "../mailer.js";

/**
 * The ONE path by which a Payment ever becomes a real SuperChat. Called
 * from the webhook route (after signature verification) and from the mock
 * provider's dev-only /mock-confirm route (which posts to the webhook
 * route itself rather than calling this directly, so the exact same code
 * path runs regardless of provider).
 *
 * Idempotency: `providerOrderId` is a unique column on Payment, and this
 * function's first move is checking whether the Payment already has a
 * linked SuperChat. A duplicate webhook delivery for an already-VERIFIED
 * payment is a safe no-op.
 */
export async function finalizeVerifiedPayment(providerOrderId, trustedWebhookStatus = null) {
  const payment = await db.payment.findUnique({
    where: { providerOrderId },
    include: { superChat: true, stream: true, supporter: true },
  });
  if (!payment) return { status: "not_found" };

  if (payment.status === "VERIFIED" && payment.superChat) {
    return { status: "already_processed", superChat: payment.superChat };
  }

  const provider = getPaymentProvider(payment.provider);
  const providerStatus = trustedWebhookStatus || await provider.verifyOrder(providerOrderId);

  if (providerStatus !== "paid") {
    await db.payment.update({
      where: { id: payment.id },
      data: { status: providerStatus === "failed" ? "FAILED" : "PENDING" },
    });
    return { status: "verification_failed" };
  }

  const tiers = parseTierConfig(payment.stream.tierConfig);
  const tier = resolveTier(payment.amountRupees, tiers);
  const now = new Date();
  const durationSeconds = payment.superStickerId ? (payment.superStickerAnimated ? 50 : 30) : tier.durationSeconds;
  const expiresAt = new Date(now.getTime() + durationSeconds * 1000);
  let monthlyRank = null;
  if (payment.supporterId) {
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const creatorStreams = await db.stream.findMany({ where: { streamerId: payment.stream.streamerId }, select: { id: true } });
    const totals = await db.superChat.groupBy({
      by: ["supporterId"],
      where: { supporterId: { not: null }, streamId: { in: creatorStreams.map((item) => item.id) }, isDemo: false, createdAt: { gte: monthStart } },
      _sum: { amountRupees: true },
    });
    const totalsBySupporter = new Map(totals.map((item) => [item.supporterId, item._sum.amountRupees || 0]));
    totalsBySupporter.set(payment.supporterId, (totalsBySupporter.get(payment.supporterId) || 0) + payment.amountRupees);
    const rankedSupporters = await db.supporter.findMany({
      where: { id: { in: [...totalsBySupporter.keys()] } },
      select: { id: true, uniqueId: true },
    });
    const ranked = rankedSupporters
      .map((supporter) => ({ ...supporter, amountRupees: totalsBySupporter.get(supporter.id) || 0 }))
      .sort((a, b) => b.amountRupees - a.amountRupees || a.uniqueId.localeCompare(b.uniqueId));
    const position = ranked.findIndex((supporter) => supporter.id === payment.supporterId);
    if (position >= 0 && position < 3) monthlyRank = position + 1;
  }

  // Transaction: mark verified + create the SuperChat atomically, so a
  // crash between the two steps can never leave a "verified but no
  // SuperChat" or "SuperChat but not verified" state.
  const superChat = await db.$transaction(async (tx) => {
    await tx.payment.update({ where: { id: payment.id }, data: { status: "VERIFIED", verifiedAt: now } });
    return tx.superChat.create({
      data: {
        streamId: payment.streamId,
        paymentId: payment.id,
        viewerName: payment.viewerName,
        message: payment.message,
        amountRupees: payment.amountRupees,
        tierId: tier.id,
        tierLabel: tier.label,
        tierColor: tier.color,
        durationSeconds,
        messageDurationSeconds: payment.superStickerId ? 0 : tier.messageDurationSeconds,
        animationIntensity: tier.animationIntensity,
        soundTipName: payment.soundTipName,
        soundTipAudioUrl: payment.soundTipAudioUrl,
        superStickerName: payment.superStickerName,
        superStickerEmoji: payment.superStickerEmoji,
        supporterId: payment.supporterId,
        supporterUniqueId: payment.supporter?.uniqueId || null,
        monthlyRank,
        isDemo: payment.isDemo,
        createdAt: now,
        expiresAt,
      },
    });
  });

  // Only broadcast to a live room; an ended stream still keeps the
  // SuperChat in history/analytics, it just never animates for nobody.
  if (payment.stream.status === "LIVE") {
    emitSuperChatNew(payment.streamId, superChat);
  }

  await sendPaymentReceipt(payment, now);
  return { status: "created", superChat };
}

async function sendPaymentReceipt(payment, verifiedAt) {
  if (!payment.supporter?.email) {
    console.warn("SuperHype payment acknowledgment skipped: no supporter email is attached to this payment.");
    return;
  }
  if (!hasMailConfig()) {
    console.warn("SuperHype payment acknowledgment skipped: email is not configured. Set SMTP_HOST, SMTP_USER, SMTP_PASS, and SMTP_FROM in server/.env.");
    return;
  }
  try {
    await sendPaymentReceiptEmail({
      to: payment.supporter.email,
      supporterName: payment.supporter.displayName,
      amountRupees: payment.amountRupees,
      streamTitle: payment.stream.title,
      paymentReference: payment.providerOrderId,
      paidAt: verifiedAt,
    });
    console.info("Sent SuperHype payment acknowledgment to the supporter account.");
  } catch (error) {
    console.error("Could not send SuperHype payment acknowledgment:", error.message);
  }
}