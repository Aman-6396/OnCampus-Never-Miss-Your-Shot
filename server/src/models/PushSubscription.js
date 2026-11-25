import mongoose from 'mongoose';

/**
 * One row per browser/device the student has enabled push on. A student
 * signed in on their phone and laptop gets two rows, both receiving pushes.
 */
const pushSubscriptionSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    endpoint: { type: String, required: true },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true }
    },
    userAgent: { type: String, default: '' },
    lastSeenAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

pushSubscriptionSchema.index({ studentId: 1, endpoint: 1 }, { unique: true });

export default mongoose.model('PushSubscription', pushSubscriptionSchema);
