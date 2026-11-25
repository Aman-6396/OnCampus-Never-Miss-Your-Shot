import User from '../models/User.js';
import { signToken } from '../middleware/auth.js';
import { ApiError, asyncHandler, ok } from '../utils/ApiError.js';
import { checkPhoneCode, sendPhoneCode } from '../services/phoneVerificationService.js';
import { ensureStudentDriveAnnouncements } from '../services/notificationService.js';

const publicUser = (u) => ({
  id: u._id, name: u.name, email: u.email, role: u.role,
  rollNumber: u.rollNumber, branch: u.branch, batchYear: u.batchYear,
  googleConnected: !!u.google?.connectedAt
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const E164_RE = /^\+[1-9]\d{7,14}$/;

/** Optional allow-list, e.g. REGISTRATION_EMAIL_DOMAINS=college.edu,gmail.com. Empty = open registration. */
function domainAllowed(email) {
  const allowed = (process.env.REGISTRATION_EMAIL_DOMAINS || '')
    .split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);
  return allowed.length === 0 || allowed.includes(email.split('@')[1]);
}

// Reject non-strings up front: a JSON body like {"email": {"$ne": null}} must be a
// clean 400, never something that reaches a Mongo query as an operator.
const asString = (v) => (typeof v === 'string' ? v.trim() : '');

export const login = asyncHandler(async (req, res) => {
  const email = asString(req.body?.email).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!email || !password) throw ApiError.badRequest('Enter your email and password');

  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user || !(await user.verifyPassword(password))) {
    throw ApiError.unauthorized('That email and password do not match');
  }
  ok(res, { token: signToken(user), user: publicUser(user) });
});

/**
 * POST /api/auth/register — creates a STUDENT account only. The body's `role`,
 * `_id`, `google` and every other field are ignored: the only inputs are name,
 * email and password, and the role is always 'student'. Admin accounts are
 * created out of band (seed script / database), never through this endpoint.
 */
export const register = asyncHandler(async (req, res) => {
  const name = asString(req.body?.name);
  const email = asString(req.body?.email).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const mobileNumber = asString(req.body?.mobileNumber);
  const otp = asString(req.body?.otp);

  if (!name) throw ApiError.badRequest('Enter your name.');
  if (!EMAIL_RE.test(email)) throw ApiError.badRequest('Enter a valid email address.');
  if (!domainAllowed(email)) throw ApiError.badRequest('Please register with your college email address.');
  if (password.length < 8) throw ApiError.badRequest('Your password must be at least 8 characters.');
  if (password.length > 128) throw ApiError.badRequest('Your password is too long.');
  if (!E164_RE.test(mobileNumber)) throw ApiError.badRequest('Enter your mobile number with country code, for example +919876543210.');
  if (!/^\d{4,10}$/.test(otp)) throw ApiError.badRequest('Enter the verification code sent to your mobile number.');

  if (await User.exists({ email })) throw new ApiError(409, 'EMAIL_TAKEN', 'An account with this email already exists. Try signing in.');
  if (await User.exists({ mobileNumber })) throw new ApiError(409, 'PHONE_TAKEN', 'This mobile number is already linked to an account.');
  if (!(await checkPhoneCode(mobileNumber, otp))) throw ApiError.badRequest('That verification code is incorrect or expired. Request a new code and try again.');

  let user;
  try {
    user = await User.create({
    name: name.slice(0, 80), email, role: 'student',
    mobileNumber, mobileVerifiedAt: new Date(),
    passwordHash: await User.hashPassword(password)
    });
  } catch (err) {
    if (err?.code === 11000) throw new ApiError(409, 'ACCOUNT_TAKEN', 'An account with this email or mobile number already exists. Try signing in.');
    throw err;
  }
  try {
    await ensureStudentDriveAnnouncements(user._id);
  } catch (err) {
    console.error('[notifications] active drive announcements could not be backfilled:', err.message);
  }
  ok(res, { token: signToken(user), user: publicUser(user) });
});

export const sendRegistrationCode = asyncHandler(async (req, res) => {
  const email = asString(req.body?.email).toLowerCase();
  const mobileNumber = asString(req.body?.mobileNumber);
  if (!EMAIL_RE.test(email)) throw ApiError.badRequest('Enter a valid college email address first.');
  if (!domainAllowed(email)) throw ApiError.badRequest('Please register with your college email address.');
  if (!E164_RE.test(mobileNumber)) throw ApiError.badRequest('Enter a mobile number in international format, for example +919876543210.');
  if (await User.exists({ email })) throw new ApiError(409, 'EMAIL_TAKEN', 'An account with this email already exists. Try signing in.');
  if (await User.exists({ mobileNumber })) throw new ApiError(409, 'PHONE_TAKEN', 'This mobile number is already linked to an account.');
  const result = await sendPhoneCode(mobileNumber);
  ok(res, {
    sent: true,
    delivery: result.delivery,
    ...(result.delivery === 'console' && process.env.NODE_ENV !== 'production'
      ? { demoCode: result.demoCode }
      : {})
  });
});

export const me = asyncHandler(async (req, res) => ok(res, publicUser(req.user)));
