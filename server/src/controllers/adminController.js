import User from '../models/User.js';
import Profile from '../models/Profile.js';
import Question from '../models/Question.js';
import AdminNotification from '../models/AdminNotification.js';
import Notification from '../models/Notification.js';
import { randomUUID } from 'crypto';
import { pushImmediately } from '../services/notificationService.js';
import { ApiError, asyncHandler, ok } from '../utils/ApiError.js';

export const listAdminNotifications = asyncHandler(async (_req, res) => {
  const rows = await Notification.aggregate([
    { $match: { $or: [{ 'meta.isAdminNotification': true }, { 'meta.isAdminBroadcast': true }] } },
    { $group: { _id: '$meta.broadcastId', title: { $first: '$title' }, message: { $first: '$message' }, sentAt: { $max: '$sentAt' }, recipients: { $sum: 1 } } },
    { $sort: { sentAt: -1 } },
    { $limit: 100 }
  ]);
  ok(res, rows.map(({ _id, ...row }) => row));
});

export const sendAdminNotification = asyncHandler(async (req, res) => {
  const title = String(req.body?.title || '').trim();
  const message = String(req.body?.message || '').trim();
  if (!title || !message) throw ApiError.badRequest('Enter both a notification title and message.');
  if (title.length > 120 || message.length > 2000) throw ApiError.badRequest('Title must be 120 characters or fewer and message 2,000 characters or fewer.');
  const studentId = String(req.body?.studentId || '').trim();
  const studentIds = Array.isArray(req.body?.studentIds) ? [...new Set(req.body.studentIds.map(id => String(id).trim()).filter(Boolean))].slice(0, 5000) : null;
  const targeted = Boolean(studentId || studentIds);
  const studentQuery = studentId ? { _id:studentId, role:'student' } : studentIds ? { _id:{ $in:studentIds }, role:'student' } : { role:'student' };
  const students = await User.find(studentQuery).select('_id').lean();
  if (studentId && !students.length) throw ApiError.notFound('Student account not found.');
  if (studentIds && !students.length) throw ApiError.badRequest('No matching student accounts were found to remind.');
  if (!students.length) throw ApiError.badRequest('There are no registered students to notify.');
  const sentAt = new Date();
  const broadcastId = randomUUID();
  const docs = await Notification.insertMany(students.map(student => ({
    studentId: student._id, type: 'GENERAL', title, message, scheduledAt: sentAt, sentAt,
    status: 'SENT', channels: { inApp: 'SENT', push: 'PENDING' },
    meta: { isAdminNotification: true, isAdminBroadcast: !targeted, broadcastId }
  })));
  await pushImmediately(docs);
  ok(res, { title, message, notified: docs.length, sentAt });
});

export const listStudents = asyncHandler(async (_req, res) => {
  const students = await User.find({ role: 'student' })
    .select('name email mobileNumber batchYear rollNumber branch cgpa')
    .sort({ batchYear: 1, name: 1 })
    .lean();
  const ids = students.map((student) => student._id);
  const profiles = await Profile.find({ userId: { $in: ids } })
    .select('userId phone firstName lastName collegeName universityName linkedinLink githubLink codingProfileLink resume.fileName')
    .lean();
  const profileByUser = new Map(profiles.map((profile) => [String(profile.userId), profile]));
  ok(res, students.map((student) => ({
    id: student._id,
    name: student.name,
    email: student.email,
    phone: student.mobileNumber || profileByUser.get(String(student._id))?.phone || '',
    batchYear: student.batchYear || null,
    enrollmentNumber: student.rollNumber || '',
    branch: student.branch || '',
    profileComplete: (() => {
      const profile = profileByUser.get(String(student._id)) || {};
      const hasSocial = [profile.linkedinLink, profile.githubLink, profile.codingProfileLink]
        .some((url) => typeof url === 'string' && /^https?:\/\//i.test(url));
      return Boolean(
        student.name && student.email && (student.mobileNumber || profile.phone) && student.rollNumber &&
        student.branch && student.batchYear && Number.isFinite(Number(student.cgpa)) &&
        profile.firstName && profile.lastName && profile.collegeName && profile.universityName &&
        hasSocial && profile.resume?.fileName
      );
    })(),
    missingProfileFields: (() => {
      const profile = profileByUser.get(String(student._id)) || {};
      const missing = [];
      if (!student.name) missing.push('name');
      if (!student.email) missing.push('email');
      if (!(student.mobileNumber || profile.phone)) missing.push('phone');
      if (!student.rollNumber) missing.push('enrollment number');
      if (!student.branch) missing.push('branch');
      if (!student.batchYear) missing.push('batch');
      if (student.cgpa == null || !Number.isFinite(Number(student.cgpa))) missing.push('CGPA');
      if (!profile.collegeName) missing.push('college name');
      if (!profile.universityName) missing.push('university name');
      if (![profile.linkedinLink, profile.githubLink, profile.codingProfileLink].some((url) => typeof url === 'string' && /^https?:\/\//i.test(url))) missing.push('social profile URL');
      if (!profile.resume?.fileName) missing.push('resume');
      return missing;
    })()
  })));
});

export const listPendingQuestions = asyncHandler(async (req, res) => {
  const questions = await Question.find({ verificationStatus: 'PENDING' })
    .populate('companyId', 'name')
    .populate('submittedBy', 'name email mobileNumber')
    .sort({ submittedAt: 1 })
    .lean();
  const questionIds = questions.map((question) => question._id);
  await AdminNotification.updateMany(
    { adminId: req.user._id, questionId: { $in: questionIds }, isRead: false },
    { $set: { isRead: true } }
  );
  ok(res, questions.map((question) => ({
    id: question._id,
    company: question.companyId?.name || 'Company',
    question: question.question,
    year: question.year,
    category: question.category,
    round: question.round || '',
    difficulty: question.difficulty || '',
    topics: question.topics || [],
    submittedAt: question.submittedAt,
    student: question.submittedBy ? {
      name: question.submittedBy.name,
      email: question.submittedBy.email,
      phone: question.submittedBy.mobileNumber || ''
    } : null
  })));
});

export const reviewQuestion = asyncHandler(async (req, res) => {
  const decision = String(req.body?.decision || '').toUpperCase();
  if (!['APPROVED', 'REJECTED'].includes(decision)) {
    throw ApiError.badRequest('Choose approve or reject for this question.');
  }
  const question = await Question.findOneAndUpdate(
    { _id: req.params.questionId, verificationStatus: 'PENDING' },
    { $set: { verificationStatus: decision, verified: decision === 'APPROVED', reviewedBy: req.user._id, reviewedAt: new Date() } },
    { new: true }
  ).populate('companyId', 'name');
  if (!question) throw ApiError.notFound('This question was already reviewed or no longer exists.');

  await AdminNotification.deleteMany({ questionId: question._id });
  if (question.submittedBy) {
    const approved = decision === 'APPROVED';
    const notification = await Notification.create({
      studentId: question.submittedBy,
      companyId: question.companyId?._id || question.companyId,
      type: 'GENERAL',
      title: approved ? 'Your question was reviewed and posted' : 'Your question was reviewed',
      message: approved
        ? `Your question for ${question.companyId?.name || 'the company'} was approved and is now in the question bank.`
        : `Your question for ${question.companyId?.name || 'the company'} was reviewed and was not posted.`,
      scheduledAt: new Date(),
      sentAt: new Date(),
      status: 'SENT',
      channels: { inApp: 'SENT', push: 'PENDING' }
    });
    await pushImmediately([notification]);
  }
  ok(res, { id: question._id, verificationStatus: question.verificationStatus });
});
