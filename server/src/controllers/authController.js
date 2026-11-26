import User from "../models/User.js";
import PendingRegistration from "../models/PendingRegistration.js";
import { signToken } from "../middleware/auth.js";
import { ApiError, asyncHandler, ok } from "../utils/ApiError.js";
import { ensureStudentDriveAnnouncements } from "../services/notificationService.js";
import {
  createEmailOtp,
  emailOtpMatches,
  sendRegistrationOtp
} from "../services/registrationEmailService.js";

const publicUser = (u) => ({
  id: u._id,
  name: u.name,
  email: u.email,
  role: u.role,
  rollNumber: u.rollNumber,
  branch: u.branch,
  batchYear: u.batchYear,
  googleConnected: !!u.google?.connectedAt,
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const asString = (v) => (typeof v === "string" ? v.trim() : "");

function domainAllowed(email) {
  const allowed = (process.env.REGISTRATION_EMAIL_DOMAINS || "")
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
  return allowed.length === 0 || allowed.includes(email.split("@")[1]);
}

function validateRegistration({ name, email, password, enrollmentNumber }) {
  if (!name) throw ApiError.badRequest("Enter your name.");
  if (!EMAIL_RE.test(email)) throw ApiError.badRequest("Enter a valid email address.");
  if (!domainAllowed(email)) {
    throw ApiError.badRequest("Please register with your college email address.");
  }
  if (password.length < 8) throw ApiError.badRequest("Your password must be at least 8 characters.");
  if (password.length > 128) throw ApiError.badRequest("Your password is too long.");
  if (!/^\d{1,30}$/.test(enrollmentNumber)) {
    throw ApiError.badRequest("Enter a valid enrollment number using digits only.");
  }
}

async function assertRegistrationIdentityAvailable(email, enrollmentNumber) {
  if (await User.exists({ email })) {
    throw new ApiError(409, "EMAIL_TAKEN", "An account with this email already exists. Try signing in.");
  }
  if (await User.exists({ rollNumber: enrollmentNumber })) {
    throw new ApiError(409, "ENROLLMENT_TAKEN", "This enrollment number is already registered.");
  }
}

async function deliverOtp(pending, code) {
  try {
    await sendRegistrationOtp(pending.email, pending.name, code);
  } catch (error) {
    await PendingRegistration.deleteOne({ _id: pending._id }).catch(() => {});
    throw new ApiError(503, "EMAIL_DELIVERY_FAILED", error.message || "We could not send your verification email.");
  }
}

export const login = asyncHandler(async (req, res) => {
  const email = asString(req.body?.email).toLowerCase();
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!email || !password) throw ApiError.badRequest("Enter your email and password");

  const user = await User.findOne({ email }).select("+passwordHash");
  if (!user || !(await user.verifyPassword(password))) {
    throw ApiError.unauthorized("That email and password do not match");
  }
  ok(res, { token: signToken(user), user: publicUser(user) });
});

/** POST /api/auth/register — validate details and email a short-lived OTP. */
export const requestRegistrationOtp = asyncHandler(async (req, res) => {
  const name = asString(req.body?.name);
  const email = asString(req.body?.email).toLowerCase();
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const enrollmentNumber = asString(req.body?.enrollmentNumber || req.body?.rollNumber);

  validateRegistration({ name, email, password, enrollmentNumber });
  await assertRegistrationIdentityAvailable(email, enrollmentNumber);

  const previous = await PendingRegistration.findOne({ email });
  if (previous && previous.resendAvailableAt > new Date()) {
    const seconds = Math.ceil((previous.resendAvailableAt.getTime() - Date.now()) / 1000);
    throw new ApiError(429, "OTP_COOLDOWN", `Please wait ${seconds} seconds before requesting another code.`);
  }

  const otp = createEmailOtp();
  const passwordHash = await User.hashPassword(password);
  let pending;
  try {
    pending = await PendingRegistration.findOneAndUpdate(
      { email },
      {
        $set: {
          name: name.slice(0, 80),
          email,
          rollNumber: enrollmentNumber,
          passwordHash,
          otpHash: otp.hash,
          expiresAt: otp.expiresAt,
          resendAvailableAt: otp.resendAvailableAt,
          attempts: 0
        }
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
  } catch (error) {
    if (error?.code === 11000) {
      throw new ApiError(409, "REGISTRATION_PENDING", "A registration request is already being processed. Please try again.");
    }
    throw error;
  }

  await deliverOtp(pending, otp.code);
  ok(res, { email, expiresInSeconds: 300, resendAfterSeconds: 60 });
});

/** POST /api/auth/register/resend-otp */
export const resendRegistrationOtp = asyncHandler(async (req, res) => {
  const email = asString(req.body?.email).toLowerCase();
  if (!EMAIL_RE.test(email)) throw ApiError.badRequest("Enter a valid email address.");

  const pending = await PendingRegistration.findOne({ email });
  if (!pending || pending.expiresAt <= new Date()) {
    if (pending) await PendingRegistration.deleteOne({ _id: pending._id });
    throw ApiError.badRequest("Your verification request has expired. Please submit the registration form again.");
  }
  if (pending.resendAvailableAt > new Date()) {
    const seconds = Math.ceil((pending.resendAvailableAt.getTime() - Date.now()) / 1000);
    throw new ApiError(429, "OTP_COOLDOWN", `Please wait ${seconds} seconds before requesting another code.`);
  }

  const otp = createEmailOtp();
  pending.otpHash = otp.hash;
  pending.expiresAt = otp.expiresAt;
  pending.resendAvailableAt = otp.resendAvailableAt;
  pending.attempts = 0;
  await pending.save();

  await deliverOtp(pending, otp.code);
  ok(res, { email, expiresInSeconds: 300, resendAfterSeconds: 60 });
});

/** POST /api/auth/register/verify-otp — account is created only after email proof. */
export const verifyRegistrationOtp = asyncHandler(async (req, res) => {
  const email = asString(req.body?.email).toLowerCase();
  const code = asString(req.body?.otp);
  if (!EMAIL_RE.test(email)) throw ApiError.badRequest("Enter a valid email address.");
  if (!/^\d{6}$/.test(code)) throw ApiError.badRequest("Enter the 6-digit verification code.");

  const pending = await PendingRegistration.findOne({ email }).select("+passwordHash +otpHash");
  if (!pending || pending.expiresAt <= new Date()) {
    if (pending) await PendingRegistration.deleteOne({ _id: pending._id });
    throw ApiError.badRequest("Your verification code has expired. Please register again.");
  }
  if (pending.attempts >= 5) {
    await PendingRegistration.deleteOne({ _id: pending._id });
    throw new ApiError(429, "OTP_ATTEMPTS_EXCEEDED", "Too many incorrect codes. Please register again.");
  }

  if (!emailOtpMatches(code, pending.otpHash)) {
    pending.attempts += 1;
    const attemptsLeft = Math.max(0, 5 - pending.attempts);
    if (attemptsLeft === 0) await PendingRegistration.deleteOne({ _id: pending._id });
    else await pending.save();
    throw new ApiError(400, "OTP_INVALID", attemptsLeft
      ? `That code is incorrect. ${attemptsLeft} attempts remaining.`
      : "Too many incorrect codes. Please register again.");
  }

  await assertRegistrationIdentityAvailable(email, pending.rollNumber);

  let user;
  try {
    user = await User.create({
      name: pending.name,
      email: pending.email,
      rollNumber: pending.rollNumber,
      role: "student",
      passwordHash: pending.passwordHash,
      emailVerifiedAt: new Date()
    });
  } catch (error) {
    if (error?.code === 11000) {
      throw new ApiError(409, "REGISTRATION_CONFLICT", "This email or enrollment number is already registered. Please sign in or contact the placement cell.");
    }
    throw error;
  }

  await PendingRegistration.deleteOne({ _id: pending._id });
  try {
    await ensureStudentDriveAnnouncements(user._id);
  } catch (error) {
    console.error("[notifications] active drive announcements could not be backfilled:", error.message);
  }

  ok(res, { token: signToken(user), user: publicUser(user) });
});

export const me = asyncHandler(async (req, res) => ok(res, publicUser(req.user)));
