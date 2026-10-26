import nodemailer from "nodemailer";

export function hasMailConfig() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && process.env.SMTP_FROM);
}

export async function sendPasswordResetEmail({ to, resetUrl }) {
  if (!hasMailConfig()) throw new Error("SMTP email is not configured");

  const port = Number(process.env.SMTP_PORT || 587);
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });

  await transporter.sendMail({
    from: process.env.SMTP_FROM,
    to,
    subject: "Reset your SuperHype password",
    text: `Use this link to set a new SuperHype password. It expires in 30 minutes and can only be used once.\n\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
    html: `<p>We received a request to reset your SuperHype password.</p><p><a href="${resetUrl}">Set a new password</a></p><p>This link expires in 30 minutes and can only be used once. If you did not request this, you can ignore this email.</p>`,
  });
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

export async function sendPaymentReceiptEmail({ to, supporterName, amountRupees, streamTitle, paymentReference, paidAt }) {
  if (!hasMailConfig()) throw new Error("SMTP email is not configured");

  const safeName = escapeHtml(supporterName);
  const safeTitle = escapeHtml(streamTitle);
  const safeReference = escapeHtml(paymentReference);
  const paidDate = new Date(paidAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
  const subject = "Your SuperHype payment acknowledgment";
  const text = `Hi ${supporterName},\n\nYour payment was successful.\n\nAmount: ₹${amountRupees}\nStream: ${streamTitle}\nPayment reference: ${paymentReference}\nPaid on: ${paidDate} (IST)\n\nThank you for supporting the creator!\nSuperHype`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#202033"><h1 style="color:#7657ff">SuperHype</h1><h2>Payment successful</h2><p>Hi ${safeName}, thanks for supporting the creator.</p><table style="border-collapse:collapse;width:100%"><tr><td style="padding:8px;border-bottom:1px solid #eee">Amount</td><td style="padding:8px;border-bottom:1px solid #eee"><strong>₹${amountRupees}</strong></td></tr><tr><td style="padding:8px;border-bottom:1px solid #eee">Stream</td><td style="padding:8px;border-bottom:1px solid #eee">${safeTitle}</td></tr><tr><td style="padding:8px;border-bottom:1px solid #eee">Payment reference</td><td style="padding:8px;border-bottom:1px solid #eee">${safeReference}</td></tr><tr><td style="padding:8px">Paid on</td><td style="padding:8px">${escapeHtml(paidDate)} (IST)</td></tr></table><p>Keep this email as your payment acknowledgment.</p></div>`;

  const port = Number(process.env.SMTP_PORT || 587);
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  await transporter.sendMail({ from: process.env.SMTP_FROM, to, subject, text, html });
}
