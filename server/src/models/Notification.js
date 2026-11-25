import mongoose from 'mongoose';
import { NOTIFICATION_TYPES } from '../config/constants.js';

const notificationSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', default: null },
    driveId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlacementDrive', default: null, index: true },
    eventId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlacementEvent', default: null },

    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true },
    message: { type: String, default: '' },

    scheduledAt: { type: Date, required: true, index: true },
    sentAt: { type: Date, default: null },

    // Read state and delivery state are independent: a notification can be
    // SENT and unread, or (in principle) FAILED and still marked read after
    // the student saw it fail in a debug view. Kept as two separate fields
    // rather than folding "read" into the status enum.
    isRead: { type: Boolean, default: false },
    status: { type: String, enum: ['PENDING', 'SENT', 'FAILED', 'CANCELLED'], default: 'PENDING', index: true },

    // Per-channel delivery outcome, so a push failure doesn't hide the
    // in-app notification that already succeeded.
    channels: {
      inApp: { type: String, enum: ['PENDING', 'SENT', 'FAILED', 'CANCELLED'], default: 'PENDING' },
      push: { type: String, enum: ['PENDING', 'SENT', 'FAILED', 'CANCELLED', 'SKIPPED'], default: 'SKIPPED' },
      email: { type: String, enum: ['PENDING', 'SENT', 'FAILED', 'CANCELLED', 'SKIPPED'], default: 'SKIPPED' }
    },

    meta: {
      offsetMinutes: { type: Number, default: null },
      isDriveAnnouncement: { type: Boolean, default: false },
      isAdminNotification: { type: Boolean, default: false },
      isAdminBroadcast: { type: Boolean, default: false },
      broadcastId: { type: String, default: '' }
    }
  },
  { timestamps: true }
);

// Prevents a duplicate reminder if the scheduler runs twice or an event is reconciled.
notificationSchema.index(
  { studentId: 1, eventId: 1, type: 1, 'meta.offsetMinutes': 1 },
  { unique: true, partialFilterExpression: { eventId: { $type: 'objectId' } } }
);
notificationSchema.index({ studentId: 1, status: 1, scheduledAt: -1 });
notificationSchema.index({ studentId: 1, isRead: 1, status: 1 });
notificationSchema.index(
  { studentId: 1, driveId: 1 },
  { unique: true, partialFilterExpression: { 'meta.isDriveAnnouncement': true } }
);

export default mongoose.model('Notification', notificationSchema);
