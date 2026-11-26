import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // Set for accounts created through the email-OTP registration flow.
    // Existing accounts remain valid and are not forced to verify again.
    emailVerifiedAt: { type: Date },
    // Verified contact used during student registration (Twilio Verify).
    mobileNumber: { type: String, trim: true, unique: true, sparse: true },
    mobileVerifiedAt: { type: Date },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['student', 'admin'], default: 'student', index: true },

    // Profile fields are owned by the Profile module; declared here so the
    // shared model stays single-source. Do not add profile logic to this branch.
    rollNumber: { type: String, trim: true },
    branch: { type: String, trim: true },
    batchYear: { type: Number },
    cgpa: { type: Number },

    // Owned by this module (Google Calendar integration).
    google: {
      refreshToken: { type: String, select: false },
      email: String,
      calendarId: { type: String, default: 'primary' },
      connectedAt: Date
    },

    // Owned by this module (browser push preferences). Subscriptions
    // themselves live in PushSubscription — this is just the on/off switch
    // and any future per-channel opt-outs.
    notificationPreferences: {
      push: { type: Boolean, default: true },
      email: { type: Boolean, default: false }
    }
  },
  { timestamps: true }
);

userSchema.methods.verifyPassword = function (plain) {
  return bcrypt.compare(plain, this.passwordHash);
};

userSchema.statics.hashPassword = function (plain) {
  return bcrypt.hash(plain, 10);
};

export default mongoose.model('User', userSchema);
