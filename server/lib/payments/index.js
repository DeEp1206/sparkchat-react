import { mockProvider } from "./mockProvider.js";
import { razorpayProvider } from "./razorpayProvider.js";
import { youpiProvider, isYoupiConfigured } from "./youpiProvider.js";

export function getPaymentProvider(providerId = process.env.PAYMENT_PROVIDER || "mock") {
  if (providerId === "youpi") return youpiProvider;
  return providerId === "razorpay" ? razorpayProvider : mockProvider;
}

export { isYoupiConfigured };
