import crypto from "crypto";

// Real UPI-capable gateway adapter (Razorpay Orders API + webhooks).
//
// This is the ONLY file that should ever reference RAZORPAY_KEY_ID /
// RAZORPAY_KEY_SECRET / RAZORPAY_WEBHOOK_SECRET. Keys are read from
// process.env at call time (server-only) and are never sent to the
// browser — the client only ever receives clientPayload, which for
// Razorpay would be { orderId, keyId } (public key id, not the secret).
//
// Left as a clearly-marked integration point rather than fully wired, per
// the brief's own instruction to isolate real gateway integration and use
// a safe sandbox provider rather than fake real payments. To activate:
// set PAYMENT_PROVIDER=razorpay, fill in the three env vars, then
// implement the two fetch() calls below against Razorpay's REST API
// (https://razorpay.com/docs/api/orders/).

function requireEnv(name) {
  const val = process.env[name];
  if (!val) throw new Error(`${name} is required when PAYMENT_PROVIDER=razorpay`);
  return val;
}

export const razorpayProvider = {
  id: "razorpay",

  async createOrder(params) {
    const keyId = requireEnv("RAZORPAY_KEY_ID");
    const keySecret = requireEnv("RAZORPAY_KEY_SECRET");

    // Real implementation: POST https://api.razorpay.com/v1/orders with
    // Basic auth (keyId:keySecret), amount in paise, and
    // params.idempotencyKey as the `receipt` field (Razorpay dedupes
    // orders sharing a receipt within your account).
    //
    // const res = await fetch("https://api.razorpay.com/v1/orders", {
    //   method: "POST",
    //   headers: {
    //     Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`,
    //     "Content-Type": "application/json",
    //   },
    //   body: JSON.stringify({
    //     amount: params.amountRupees * 100,
    //     currency: "INR",
    //     receipt: params.idempotencyKey,
    //     notes: { streamId: params.streamId, viewerName: params.viewerName },
    //   }),
    // });
    // const order = await res.json();
    // return { providerOrderId: order.id, clientPayload: { provider: "razorpay", orderId: order.id, keyId } };

    throw new Error(
      "razorpayProvider.createOrder is a wiring stub — implement the Razorpay Orders API call described above, then remove this throw.",
    );
  },

  async verifyOrder(_providerOrderId) {
    // Real implementation: GET https://api.razorpay.com/v1/orders/{id}/payments
    // with Basic auth, map Razorpay's payment `status` ("captured" -> "paid",
    // "failed" -> "failed", else "pending").
    throw new Error("razorpayProvider.verifyOrder is a wiring stub — implement against the Razorpay API.");
  },

  verifyWebhookSignature(rawBody, signatureHeader) {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!webhookSecret || !signatureHeader) return null;

    // Razorpay signs webhooks as HMAC-SHA256(rawBody, webhookSecret), sent
    // in the X-Razorpay-Signature header. This part is real and correct.
    const expected = crypto.createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
    const bufA = Buffer.from(expected);
    const bufB = Buffer.from(signatureHeader);
    const valid = bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
    if (!valid) return null;

    try {
      const parsed = JSON.parse(rawBody);
      const payment = parsed?.payload?.payment?.entity;
      if (!payment) return null;
      return { providerOrderId: payment.order_id, status: payment.status === "captured" ? "paid" : "failed" };
    } catch {
      return null;
    }
  },
};
