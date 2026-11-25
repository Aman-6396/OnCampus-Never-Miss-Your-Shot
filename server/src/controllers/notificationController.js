import Notification from '../models/Notification.js';
import Application from '../models/Application.js';
import { ensureStudentDriveAnnouncements } from '../services/notificationService.js';
import { ApiError, asyncHandler, ok } from '../utils/ApiError.js';

const STATUS_NOTICE_TYPES = ['INTERVIEW_SHORTLISTED', 'FINAL_SELECTION', 'RESULT'];

async function deliveredNotificationQuery(studentId) {
  const query = { studentId, status: 'SENT' };
  const applications = await Application.find({ studentId }).select('companyId status').lean();
  const appliedOnlyCompanies = applications.filter((application) => application.status === 'APPLIED').map((application) => application.companyId);
  if (appliedOnlyCompanies.length) {
    query.$nor = [{ companyId: { $in: appliedOnlyCompanies }, type: { $in: STATUS_NOTICE_TYPES } }];
  }
  return query;
}

/**
 * GET /api/notifications
 * "Delivered" means status SENT — a student only ever sees notifications the
 * scheduler has actually dispatched. Read state is the separate `isRead`
 * flag, so marking something read never has to fight with delivery status.
 */
export const listNotifications = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(100, parseInt(req.query.limit) || 25);

  // New accounts should still see active drives announced before they registered.
  await ensureStudentDriveAnnouncements(req.user._id);
  // Hide stale/seeded stage notices if this student has only applied and no admin has advanced them.
  const query = await deliveredNotificationQuery(req.user._id);
  if (req.query.unreadOnly === 'true') query.isRead = false;
  if (req.query.type) query.type = { $in: req.query.type.split(',') };

  const [items, total, unreadCount] = await Promise.all([
    Notification.find(query)
      .sort({ sentAt: -1, scheduledAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('companyId', 'name logo slug')
      .lean(),
    Notification.countDocuments(query),
    Notification.countDocuments({ ...query, isRead: false })
  ]);

  ok(
    res,
    items.map((n) => ({
      id: n._id,
      type: n.type,
      title: n.title,
      message: n.message,
      isRead: n.isRead,
      sentAt: n.sentAt || n.scheduledAt,
      eventId: n.eventId,
      driveId: n.driveId,
      isDriveAnnouncement: Boolean(n.meta?.isDriveAnnouncement),
      channels: n.channels,
      isAdminNotification: Boolean(n.meta?.isAdminNotification || n.meta?.isAdminBroadcast),
      company: n.companyId ? { id: n.companyId._id, name: n.companyId.name, logo: n.companyId.logo } : null
    })),
    { total, unreadCount, page, limit }
  );
});

export const markRead = asyncHandler(async (req, res) => {
  const n = await Notification.findOneAndUpdate(
    { _id: req.params.id, studentId: req.user._id },
    { $set: { isRead: true } },
    { new: true }
  );
  if (!n) throw ApiError.notFound('Notification not found');
  ok(res, { id: n._id, isRead: true });
});

export const markAllRead = asyncHandler(async (req, res) => {
  const { modifiedCount } = await Notification.updateMany(
    { studentId: req.user._id, isRead: false, status: 'SENT' },
    { $set: { isRead: true } }
  );
  ok(res, { updated: modifiedCount });
});

/** GET /api/notifications/unread-count */
export const unreadCount = asyncHandler(async (req, res) => {
  const query = await deliveredNotificationQuery(req.user._id);
  const count = await Notification.countDocuments({ ...query, isRead: false });
  ok(res, { unreadCount: count });
});
