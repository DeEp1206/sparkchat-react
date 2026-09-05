import crypto from "crypto";

// Safe sandbox provider for local dev and the demo flow. It never marks a
// payment "paid" on its own — creating an order returns a pending mock
// order id. The only way it becomes "paid" is through the explicit
// POST /api/payments/mock-confirm endpoint, which simulates what a real
// gateway's webhook would report, complete with a real HMAC signature, so
// the signature-verification code path is genuinely exercised.
const mockOrderStore = new Map();
const MOCK_SECRET = "mock-dev-webhook-secret";

export function setMockOrderStatus(providerOrderId, status) {
  mockOrderStore.set(providerOrderId, status);
}

export function signMockWebhook(payload) {
  return crypto.createHmac("sha256", MOCK_SECRET).update(JSON.stringify(payload)).digest("hex");
}

export const mockProvider = {
  id: "mock",

  async createOrder(params) {
    const providerOrderId = `mock_${crypto.randomUUID()}`;
    mockOrderStore.set(providerOrderId, "pending");
    return {
      providerOrderId,
      clientPayload: {
        provider: "mock",
        providerOrderId,
        amountRupees: params.amountRupees,
        note: "Sandbox mode: no real money moves. Use the confirm/fail buttons to simulate a gateway callback.",
      },
    };
  },

  async verifyOrder(providerOrderId) {
    return mockOrderStore.get(providerOrderId) || "pending";
  },

  verifyWebhookSignature(rawBody, signatureHeader) {
    const expected = crypto.createHmac("sha256", MOCK_SECRET).update(rawBody).digest("hex");
    if (!signatureHeader || signatureHeader !== expected) return null;
    try {
      const parsed = JSON.parse(rawBody);
      return { providerOrderId: parsed.providerOrderId, status: parsed.status };
    } catch {
      return null;
    }
  },
};
