import mongoose from 'mongoose';
import { EVENT_TYPES, APPLICATION_STATUS, DEFAULT_REMINDER_OFFSETS } from '../config/constants.js';

const placementEventSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    title: { type: String, required: true, trim: true },
    eventType: { type: String, enum: EVENT_TYPES, required: true, index: true },

    startDateTime: { type: Date, required: true, index: true },
    endDateTime: { type: Date, default: null },
    description: { type: String, default: '' },
    location: { type: String, default: '' },
    venueType: { type: String, enum: ['ONLINE', 'CAMPUS', 'OFFSITE', 'NA'], default: 'NA' },

    round: {
      number: { type: Number, default: null },
      name: { type: String, default: '' }
    },

    applicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Application', default: null },
    driveId: { type: mongoose.Schema.Types.ObjectId, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    // Explicit roster — used when an admin uploads a shortlist.
    eligibleStudents: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true }],

    // Rule-based audience — used when the event applies to a funnel stage.
    audience: {
      mode: { type: String, enum: ['ALL', 'ROSTER', 'STATUS'], default: 'STATUS' },
      requiredStatuses: [{ type: String, enum: APPLICATION_STATUS }]
    },

    reminderSettings: {
      enabled: { type: Boolean, default: true },
      offsets: { type: [Number], default: DEFAULT_REMINDER_OFFSETS } // minutes before start
    },

    googleCalendarEnabled: { type: Boolean, default: true },
    status: {
      type: String,
      enum: ['SCHEDULED', 'RESCHEDULED', 'COMPLETED', 'CANCELLED'],
      default: 'SCHEDULED',
      index: true
    }
  },
  { timestamps: true }
);

placementEventSchema.index({ startDateTime: 1, companyId: 1 });
placementEventSchema.index(
  { driveId: 1, 'round.number': 1 },
  { unique: true, partialFilterExpression: { eventType: 'DRIVE', 'round.number': { $type: 'number' } } }
);

placementEventSchema.virtual('isPast').get(function () {
  return (this.endDateTime || this.startDateTime) < new Date();
});

placementEventSchema.set('toJSON', { virtuals: true });
placementEventSchema.set('toObject', { virtuals: true });

export default mongoose.model('PlacementEvent', placementEventSchema);
