import mongoose from "mongoose";

// Temporary registration data only. The OTP and password are both stored as
// hashes; the record expires automatically after the OTP validity window.
const pendingRegistrationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true, unique: true },
    rollNumber: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    otpHash: { type: String, required: true, select: false },
    expiresAt: { type: Date, required: true, expires: 0 },
    resendAvailableAt: { type: Date, required: true },
    attempts: { type: Number, default: 0 }
  },
  { timestamps: true }
);

export default mongoose.model("PendingRegistration", pendingRegistrationSchema);
