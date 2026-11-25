import mongoose from 'mongoose';

const adminNotificationSchema = new mongoose.Schema({
  adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  questionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Question', required: true },
  type: { type: String, enum: ['QUESTION_SUBMITTED'], default: 'QUESTION_SUBMITTED' },
  title: { type: String, required: true },
  message: { type: String, required: true },
  isRead: { type: Boolean, default: false }
}, { timestamps: true });

adminNotificationSchema.index({ adminId: 1, questionId: 1 }, { unique: true });

export default mongoose.model('AdminNotification', adminNotificationSchema);
