import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { login, register, sendRegistrationCode, me } from '../controllers/authController.js';
import { auth } from '../middleware/auth.js';

// Brute-force protection for credential endpoints, stricter than the global API limiter.
// Counts failures and successes alike, per IP. Tunable via env for load tests.
const credentialLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.AUTH_RATE_LIMIT_MAX) || 30,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) =>
    res.status(429).json({
      success: false,
      error: { code: 'TOO_MANY_ATTEMPTS', message: 'Too many attempts. Please wait a few minutes and try again.' }
    })
});
const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.OTP_RATE_LIMIT_MAX) || 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({
    success: false,
    error: { code: 'TOO_MANY_OTP_REQUESTS', message: 'Too many verification code requests. Wait 15 minutes and try again.' }
  })
});

const router = Router();
router.post('/login', credentialLimiter, login);
router.post('/registration-code', otpLimiter, sendRegistrationCode);
router.post('/register', credentialLimiter, register);
router.get('/me', auth, me);
export default router;
