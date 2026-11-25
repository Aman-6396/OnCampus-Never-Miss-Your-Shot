import mongoose from 'mongoose';
import { APPLICATION_STATUS } from '../config/constants.js';

/**
 * Join between a student and a company drive.
 * WRITES are owned by the JD/Apply module and the Admin portal.
 * The Calendar module only READS this to resolve event eligibility.
 */
const applicationSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    driveId: { type: mongoose.Schema.Types.ObjectId },
    jdId: { type: mongoose.Schema.Types.ObjectId },
    rosterBranch: { type: String, default: '' },
    rosterBatchYear: { type: String, default: '' },
    rosterStage: { type: String, default: '' },
    rosterStageHistory: { type: [String], default: [] },
    status: { type: String, enum: APPLICATION_STATUS, default: 'APPLIED', index: true },
    statusHistory: [
      {
        status: { type: String, enum: APPLICATION_STATUS },
        changedAt: { type: Date, default: Date.now },
        changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        note: String
      }
    ],
    appliedAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

applicationSchema.index({ studentId: 1, companyId: 1 }, { unique: true });

export default mongoose.model('Application', applicationSchema);
