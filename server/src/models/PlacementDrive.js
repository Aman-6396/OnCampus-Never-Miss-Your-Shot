import mongoose from 'mongoose';

/**
 * A lightweight, open-to-everyone job posting — "Infosys is hiring, apply
 * by the 20th, here's the form." This is NOT the eligibility-gated per-round
 * calendar (that's PlacementEvent) and it is NOT an internal application
 * tracker (that's Application, owned by the JD/Apply module) — applying
 * happens on an external form via `applyUrl`, exactly as in the source
 * project this was migrated from.
 *
 * Creating a drive auto-generates PlacementEvent rows (deadline + exam, when
 * given) with audience.mode 'ALL' and this drive's _id in `driveId` — the
 * field PlacementEvent already reserved for this. From there, reminders,
 * push and Google sync all flow through the existing audienceSyncService
 * with no drive-specific delivery code.
 */
const placementDriveSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    creationRequestId: { type: String, trim: true, maxlength: 100, default: undefined },
    serialNumber: { type: Number, unique: true, sparse: true, index: true },
    status: { type: String, enum: ['Active', 'Closed'], default: 'Active', index: true },

    lastDateToApply: { type: Date, required: true },
    examDate: { type: Date, default: null },

    location: { type: String, default: '' },
    salary: { type: String, default: '' },
    bondDetails: { type: String, default: 'None' },
    description: { type: String, default: '' },
    applyUrl: { type: String, default: '' },
    resourcePdf: {
      fileName: { type: String, default: '' },
      storagePath: { type: String, default: '' },
      sizeBytes: { type: Number, default: 0 },
      uploadedAt: { type: Date, default: null }
    },

    // Additional TNP dashboard fields. Kept on the drive so the admin form
    // can round-trip its data without creating a parallel Job collection.
    jobRole: { type: String, default: '' },
    designation: { type: String, default: '' },
    employmentType: { type: String, default: '' },
    payType: { type: String, default: 'Package / CTC' },
    stipend: { type: String, default: '' },
    openings: { type: Number, min: 1, default: null },
    duration: { type: String, default: '' },
    ppo: { type: String, default: '' },
    eligibleBranches: { type: String, default: '' },
    eligibleBatch: { type: String, default: '' },
    eligibility: { type: String, default: '' },
    driveVenue: { type: String, default: '' },
    driveTime: { type: String, default: '' },
    assessmentMode: { type: String, default: '' },
    assessmentDetails: { type: String, default: '' },
    totalRounds: { type: Number, min: 1, max: 20, default: 2 },
    roundSchedule: [{
      roundNumber: { type: Number, required: true },
      scheduledAt: { type: Date, required: true },
      eventId: { type: mongoose.Schema.Types.ObjectId, ref: 'PlacementEvent', default: null }
    }],
    driveRoster: [{
      rosterKey: { type: String, required: true },
      name: { type: String, default: '' },
      email: { type: String, default: '' },
      enrollment: { type: String, default: '' },
      phone: { type: String, default: '' },
      branch: { type: String, default: '' },
      batchYear: { type: String, default: '' },
      stage: { type: String, default: 'Round 1' },
      stageHistory: { type: [String], default: [] },
      importedAt: { type: Date, default: Date.now }
    }],

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    // PlacementEvent _ids this drive generated, so an update/cancel can find
    // and patch them instead of creating new ones.
    generatedEventIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'PlacementEvent' }]
  },
  { timestamps: true }
);

placementDriveSchema.index({ status: 1, lastDateToApply: -1 });
placementDriveSchema.index(
  { createdBy: 1, creationRequestId: 1 },
  { unique: true, partialFilterExpression: { creationRequestId: { $type: 'string' } } }
);

export default mongoose.model('PlacementDrive', placementDriveSchema);

