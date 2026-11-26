import { Router } from "express";
import rateLimit from "express-rate-limit";
import { login, requestRegistrationOtp, resendRegistrationOtp, verifyRegistrationOtp, me } from "../controllers/authController.js";
import { auth } from "../middleware/auth.js";

// Brute-force protection for credential endpoints.
const credentialLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.AUTH_RATE_LIMIT_MAX) || 30,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) =>
    res.status(429).json({
      success: false,
      error: {
        code: "TOO_MANY_ATTEMPTS",
        message: "Too many attempts. Please wait a few minutes and try again.",
      },
    }),
});

const otpRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({
    success: false,
    error: { code: "OTP_RATE_LIMIT", message: "Too many verification emails requested. Please try again later." }
  })
});

const otpVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({
    success: false,
    error: { code: "OTP_RATE_LIMIT", message: "Too many verification attempts. Please try again later." }
  })
});

const router = Router();

router.post("/login", credentialLimiter, login);
router.post("/register", otpRequestLimiter, requestRegistrationOtp);
router.post("/register/resend-otp", otpRequestLimiter, resendRegistrationOtp);
router.post("/register/verify-otp", otpVerifyLimiter, verifyRegistrationOtp);
router.get("/me", auth, me);

export default router;
