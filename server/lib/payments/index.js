import { mockProvider } from "./mockProvider.js";
import { razorpayProvider } from "./razorpayProvider.js";

export function getPaymentProvider() {
  return (process.env.PAYMENT_PROVIDER || "mock") === "razorpay" ? razorpayProvider : mockProvider;
}
