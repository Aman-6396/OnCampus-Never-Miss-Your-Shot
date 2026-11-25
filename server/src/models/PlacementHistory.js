import mongoose from 'mongoose';

const placementHistorySchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    year: { type: Number, required: true },
    // null is meaningful: "the drive happened, the count was never published".
    studentsSelected: { type: Number, default: null },
    studentsAppeared: { type: Number, default: null },
    roles: [{ type: String }],
    ctc: { type: String, default: '' },
    rounds: [{ type: String }],
    dataAvailable: { type: Boolean, default: true },
    notes: { type: String, default: '' }
  },
  { timestamps: true }
);

placementHistorySchema.index({ companyId: 1, year: -1 }, { unique: true });

export default mongoose.model('PlacementHistory', placementHistorySchema);
