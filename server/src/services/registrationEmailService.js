import nodemailer from "nodemailer";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { sendRegistrationOtpBrevo } from "./brevoRegistrationEmailService.js";

const OTP_TTL_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;

function otpSecret() {
  const secret = process.env.EMAIL_OTP_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("Set EMAIL_OTP_SECRET (at least 32 characters) in the server environment.");
  }
  return secret;
}

function smtpConfig() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM_EMAIL } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !SMTP_FROM_EMAIL) {
    throw new Error("Email verification is not configured. Set SMTP_HOST, SMTP_USER, SMTP_PASS, and SMTP_FROM_EMAIL.");
  }
  const port = Number(SMTP_PORT || 587);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("SMTP_PORT must be a valid port number.");
  }
  return {
    host: SMTP_HOST,
    port,
    secure: String(process.env.SMTP_SECURE || (port === 465)).toLowerCase() === "true",
    auth: { user: SMTP_USER, pass: SMTP_PASS },
    from: process.env.SMTP_FROM_NAME
      ? `"${process.env.SMTP_FROM_NAME.replace(/["\r\n]/g, "")}" <${SMTP_FROM_EMAIL}>`
      : SMTP_FROM_EMAIL,
  };
}

export function createEmailOtp() {
  const code = String(randomInt(100000, 1000000));
  const hash = createHmac("sha256", otpSecret()).update(code).digest("hex");
  const now = Date.now();
  return {
    code,
    hash,
    expiresAt: new Date(now + OTP_TTL_MS),
    resendAvailableAt: new Date(now + RESEND_COOLDOWN_MS),
  };
}

export function emailOtpMatches(code, storedHash) {
  const actual = createHmac("sha256", otpSecret()).update(String(code)).digest();
  const expected = Buffer.from(storedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function sendRegistrationOtp(email, name, code) {
  const provider = (process.env.EMAIL_PROVIDER || "smtp").trim().toLowerCase();
  if (provider === "brevo") return sendRegistrationOtpBrevo(email, name, code);
  if (provider !== "smtp") {
    throw new Error('EMAIL_PROVIDER must be either "smtp" or "brevo".');
  }

  const config = smtpConfig();
  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.auth,
  });
  const safeName = String(name).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[char]));
  await transporter.sendMail({
    from: config.from,
    to: email,
    subject: "Your OnCampus verification code",
    text: `Hi ${name},\n\nYour OnCampus email verification code is ${code}.\nIt expires in 5 minutes. Do not share this code with anyone.\n\nIf you did not request this, you can ignore this email.`,
    html: `<main style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#173348"><h2>Verify your OnCampus email</h2><p>Hi ${safeName},</p><p>Use this code to finish creating your student account:</p><p style="font-size:30px;font-weight:700;letter-spacing:8px;padding:16px;background:#f4f1ed;border-radius:10px;text-align:center">${code}</p><p>This code expires in <strong>5 minutes</strong>. Do not share it with anyone.</p><p style="color:#667085;font-size:12px">If you did not request this, you can ignore this email.</p></main>`,
  });
}

export const EMAIL_OTP_TTL_MS = OTP_TTL_MS;
export const EMAIL_OTP_RESEND_COOLDOWN_MS = RESEND_COOLDOWN_MS;
