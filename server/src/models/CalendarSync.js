import mongoose from 'mongoose';

/**
 * Projection of a PlacementEvent into a student's Google Calendar.
 * MongoDB remains the source of truth; this only records the mirror so a
 * re-sync patches the existing Google event instead of creating a duplicate.
 */
const calendarSyncSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    eventId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlacementEvent', required: true, index: true },
    googleEventId: { type: String, required: true },
    htmlLink: { type: String, default: '' },
    lastSyncedAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

calendarSyncSchema.index({ studentId: 1, eventId: 1 }, { unique: true });

export default mongoose.model('CalendarSync', calendarSyncSchema);
