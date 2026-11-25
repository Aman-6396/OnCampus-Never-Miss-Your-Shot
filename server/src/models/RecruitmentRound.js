import mongoose from 'mongoose';

/**
 * Rounds are stored per (company, year) so a company that changed its process
 * between 2022 and 2025 is represented accurately instead of being flattened
 * into one assumed pipeline.
 */
const recruitmentRoundSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    year: { type: Number, required: true, index: true },
    roundNumber: { type: Number, required: true },
    roundName: { type: String, required: true },
    roundType: {
      type: String,
      enum: ['Aptitude', 'Assessment', 'Technical Assessment', 'Group Discussion',
             'Technical Interview', 'HR Interview', 'Managerial Interview', 'Final Selection', 'Other'],
      default: 'Other'
    },
    description: { type: String, default: '' },
    durationMinutes: { type: Number, default: null },
    eliminationRound: { type: Boolean, default: true }
  },
  { timestamps: true }
);

recruitmentRoundSchema.index({ companyId: 1, year: -1, roundNumber: 1 }, { unique: true });

export default mongoose.model('RecruitmentRound', recruitmentRoundSchema);
