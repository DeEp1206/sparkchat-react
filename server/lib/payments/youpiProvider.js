import crypto from "crypto";

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} must be set to use YouPI-PG.`);
  return value;
}

export function isYoupiConfigured() {
  return Boolean(process.env.YOUPI_SCRIPT_URL?.trim() && process.env.YOUPI_PUBLIC_KEY?.trim() && process.env.YOUPI_WEBHOOK_SECRET?.trim());
}

export const youpiProvider = {
  id: "youpi",

  async createOrder(params) {
    const scriptUrl = requireEnv("YOUPI_SCRIPT_URL");
    const publicKey = requireEnv("YOUPI_PUBLIC_KEY");
    requireEnv("YOUPI_WEBHOOK_SECRET");
    const parsedUrl = new URL(scriptUrl);
    if (parsedUrl.protocol !== "https:" && parsedUrl.hostname !== "localhost") {
      throw new Error("YOUPI_SCRIPT_URL must use HTTPS (localhost is allowed for local tests).");
    }
    return {
      providerOrderId: params.idempotencyKey,
      clientPayload: { provider: "youpi", scriptUrl: parsedUrl.href, publicKey, orderId: params.idempotencyKey, amountRupees: params.amountRupees },
    };
  },

  async verifyOrder() {
    // Browser callbacks are never proof of payment. The signed server webhook
    // is the only route that can confirm a YouPI order.
    return "pending";
  },

  verifyWebhookSignature(rawBody, signatureHeader, headers = {}) {
    const secret = process.env.YOUPI_WEBHOOK_SECRET;
    if (!secret || !signatureHeader || !rawBody) return null;
    const timestamp = Number(headers["x-gateway-timestamp"]);
    if (!Number.isFinite(timestamp) || Math.abs(Date.now() - timestamp) > 5 * 60 * 1000) return null;
    const expected = `sha256=${crypto.createHmac("sha256", secret).update(rawBody).digest("hex")}`;
    const expectedBytes = Buffer.from(expected);
    const receivedBytes = Buffer.from(signatureHeader);
    if (expectedBytes.length !== receivedBytes.length || !crypto.timingSafeEqual(expectedBytes, receivedBytes)) return null;
    try {
      const parsed = JSON.parse(rawBody);
      if (headers["x-gateway-event"] !== "SUCCESS" || parsed.event !== "SUCCESS") return null;
      const amountPaise = Number(parsed.amountPaise);
      if (typeof parsed.orderId !== "string" || !parsed.orderId || !Number.isSafeInteger(amountPaise) || amountPaise < 100) return null;
      return { providerOrderId: parsed.orderId, status: "paid", amountPaise };
    } catch {
      return null;
    }
  },
};
