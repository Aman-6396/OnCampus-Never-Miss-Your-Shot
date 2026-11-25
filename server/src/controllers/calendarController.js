import PlacementEvent from '../models/PlacementEvent.js';
import CalendarSync from '../models/CalendarSync.js';
import Notification from '../models/Notification.js';
import Application from '../models/Application.js';
import { buildEligibilityFilter, isEligible } from '../services/eligibilityService.js';
import { EVENT_SEVERITY } from '../config/constants.js';
import { ApiError, asyncHandler, ok } from '../utils/ApiError.js';

const summarise = (e) => ({
  id: e._id,
  title: e.title,
  eventType: e.eventType,
  severity: EVENT_SEVERITY[e.eventType] || 'info',
  startDateTime: e.startDateTime,
  endDateTime: e.endDateTime,
  status: e.status,
  driveId: e.driveId,
  round: e.round,
  location: e.location,
  venueType: e.venueType,
  company: e.companyId
    ? { id: e.companyId._id, name: e.companyId.name, logo: e.companyId.logo, slug: e.companyId.slug }
    : null
});

/**
 * GET /api/calendar/events
 * The eligibility filter is applied inside the Mongo query. An ineligible
 * event is never loaded, so it cannot leak through a serialisation mistake.
 */
export const listEvents = asyncHandler(async (req, res) => {
  const { from, to, type, company, status } = req.query;

  const filter = await buildEligibilityFilter(req.user._id);
  const query = { ...filter };

  if (from || to) {
    query.startDateTime = {};
    if (from) query.startDateTime.$gte = new Date(from);
    if (to) query.startDateTime.$lte = new Date(to);
  }
  if (type) query.eventType = { $in: type.split(',') };
  if (company) query.companyId = company;
  if (status) query.status = status;

  const events = await PlacementEvent.find(query)
    .sort({ startDateTime: 1 })
    .populate('companyId', 'name logo slug')
    .lean();

  ok(res, events.map(summarise), { count: events.length, range: { from, to } });
});

/** GET /api/calendar/events/:id — 404, not 403, for ineligible events. */
export const getEvent = asyncHandler(async (req, res) => {
  const event = await PlacementEvent.findById(req.params.id).populate(
    'companyId',
    'name logo slug website industry headquarters'
  );
  if (!event) throw ApiError.notFound('That event no longer exists');
  if (!(await isEligible(event, req.user._id))) {
    throw ApiError.notFound('That event no longer exists');
  }

  const [reminders, sync, application] = await Promise.all([
    Notification.find({ eventId: event._id, studentId: req.user._id, status: { $ne: 'CANCELLED' } })
      .select('type scheduledAt status meta')
      .sort({ scheduledAt: 1 })
      .lean(),
    CalendarSync.findOne({ eventId: event._id, studentId: req.user._id }).lean(),
    Application.findOne({ studentId: req.user._id, companyId: event.companyId._id })
      .select('status jdId')
      .lean()
  ]);

  ok(res, {
    ...summarise(event),
    description: event.description,
    reminderSettings: event.reminderSettings,
    googleCalendarEnabled: event.googleCalendarEnabled,
    reminders: reminders.map((r) => ({
      offsetMinutes: r.meta?.offsetMinutes ?? null,
      scheduledAt: r.scheduledAt,
      delivered: r.status !== 'PENDING'
    })),
    google: sync ? { synced: true, htmlLink: sync.htmlLink, lastSyncedAt: sync.lastSyncedAt } : { synced: false },
    myApplication: application ? { status: application.status, jdId: application.jdId } : null
  });
});
