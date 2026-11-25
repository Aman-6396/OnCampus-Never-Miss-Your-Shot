import mongoose from 'mongoose';
import { QUESTION_CATEGORIES, DIFFICULTIES, VERIFICATION_STATUS } from '../config/constants.js';

const questionSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    year: { type: Number, required: true, index: true },
    category: { type: String, enum: QUESTION_CATEGORIES, required: true, index: true },
    round: { type: String, default: '' },
    question: { type: String, required: true },
    difficulty: { type: String, enum: DIFFICULTIES, default: 'Unknown' },
    topics: [{ type: String }],

    // "Student submission" (default, seed data) or "Student-recalled" for
    // anything that came through POST /api/companies/:id/questions. Never
    // labelled an official PYQ — see questionController.
    source: { type: String, default: 'Student submission' },

    // Legacy boolean, kept for the seed data and any code still reading it.
    // New code should read verificationStatus instead.
    verified: { type: Boolean, default: false },

    // Who submitted it and when — set by the server from the authenticated
    // user, never accepted from the request body.
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    submittedAt: { type: Date, default: null },

    verificationStatus: { type: String, enum: VERIFICATION_STATUS, default: 'APPROVED', index: true },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

questionSchema.index({ question: 'text', topics: 'text' });
questionSchema.index({ companyId: 1, year: -1, category: 1 });

export default mongoose.model('Question', questionSchema);
