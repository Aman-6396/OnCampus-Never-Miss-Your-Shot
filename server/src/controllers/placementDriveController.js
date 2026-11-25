import Company from '../models/Company.js';
import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { fileURLToPath } from 'url';
import PlacementDrive from '../models/PlacementDrive.js';
import Counter from '../models/Counter.js';
import PlacementEvent from '../models/PlacementEvent.js';
import Application from '../models/Application.js';
import Notification from '../models/Notification.js';
import { notifyStatusChange, notifyNewDrive, createMany, pushImmediately } from '../services/notificationService.js';
import { onEventCreated, onEventUpdated, onEventCancelled } from '../services/audienceSyncService.js';
import { ApiError, asyncHandler, ok } from '../utils/ApiError.js';

const slugify = (s) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const toApplyDeadline = (value) => {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T23:59:59.999+05:30`);
  }
  return new Date(value);
};
const toDriveStartDate = (dateValue, timeValue) => {
  const date = dateValue instanceof Date
    ? dateValue.toISOString().slice(0, 10)
    : String(dateValue || '').slice(0, 10);
  const time = String(timeValue || '').trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !time) return new Date(dateValue);
  let hour = Number(time[1]);
  const minute = Number(time[2]);
  if (minute > 59) return new Date(dateValue);
  if (time[3]) {
    if (hour < 1 || hour > 12) return new Date(dateValue);
    hour = (hour % 12) + (time[3].toUpperCase() === 'PM' ? 12 : 0);
  } else if (hour > 23) return new Date(dateValue);
  return new Date(`${date}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+05:30`);
};
const toRoundStartDate = (value) => {
  const date = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const [year, month, day] = date.split('-').map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  const parsed = new Date(`${date}T09:00:00+05:30`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};
const DRIVE_RESOURCE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'uploads', 'drive-resources');

async function ensureDriveSerials() {
  const drives = await PlacementDrive.find().sort({ createdAt: 1, _id: 1 }).select('_id serialNumber').lean();
  const highest = Math.max(0, ...drives.map(drive => Number(drive.serialNumber) || 0));
  await Counter.updateOne({ _id: 'placementDrive' }, { $max: { seq: highest } }, { upsert: true });
  for (const drive of drives) {
    if (!drive.serialNumber) {
      const counter = await Counter.findOneAndUpdate({ _id: 'placementDrive' }, { $inc: { seq: 1 } }, { upsert: true, new: true, setDefaultsOnInsert: true });
      await PlacementDrive.updateOne({ _id: drive._id, $or: [{ serialNumber: { $exists: false } }, { serialNumber: null }] }, { $set: { serialNumber: counter.seq } });
    }
  }
}

async function allocateDriveSerial() {
  await ensureDriveSerials();
  const counter = await Counter.findOneAndUpdate({ _id: 'placementDrive' }, { $inc: { seq: 1 } }, { upsert: true, new: true, setDefaultsOnInsert: true });
  return counter.seq;
}

/** Resolves a company by name, creating a minimal record if the admin typed a new one. */
async function findOrCreateCompany(name) {
  const trimmed = String(name || '').trim();
  if (!trimmed) throw ApiError.badRequest('companyName is required');
  const existing = await Company.findOne({ name: trimmed });
  if (existing) return existing;
  const baseSlug = slugify(trimmed) || 'company';
  let slug = baseSlug;
  let suffix = 2;
  while (await Company.exists({ slug })) slug = `${baseSlug}-${suffix++}`;
  return Company.create({ name: trimmed, slug });
}

const shape = (d) => ({
  id: d._id,
  jobCode: d.serialNumber ? `JOB-${String(d.serialNumber).padStart(4, '0')}` : '',
  company: d.companyId?.name ? { id: d.companyId._id, name: d.companyId.name, logo: d.companyId.logo, slug: d.companyId.slug } : d.companyId,
  status: d.status,
  lastDateToApply: d.lastDateToApply,
  examDate: d.examDate,
  location: d.location || 'Information not available.',
  salary: d.salary || 'Information not available.',
  bondDetails: d.bondDetails || 'None',
  description: d.description || 'Information not available.',
  applyUrl: d.applyUrl,
  resourcePdf: d.resourcePdf?.fileName ? { fileName: d.resourcePdf.fileName, sizeBytes: d.resourcePdf.sizeBytes, uploadedAt: d.resourcePdf.uploadedAt } : null,
  jobRole: d.jobRole || '',
  designation: d.designation || '',
  employmentType: d.employmentType || '',
  payType: d.payType || 'Package / CTC',
  stipend: d.stipend || '',
  openings: d.openings ?? '',
  duration: d.duration || '',
  ppo: d.ppo || '',
  eligibleBranches: d.eligibleBranches || '',
  eligibleBatch: d.eligibleBatch || '',
  driveVenue: d.driveVenue || '',
  driveTime: d.driveTime || '',
  assessmentMode: d.assessmentMode || '',
  assessmentDetails: d.assessmentDetails || '',
  totalRounds: d.totalRounds || 2,
  roundSchedule: (d.roundSchedule || []).map(item => ({ roundNumber:item.roundNumber, scheduledAt:item.scheduledAt, eventId:item.eventId || null })),
  updatedAt: d.updatedAt
});

/** POST /api/placement-drives/:id/resource — admin uploads a student-visible PDF. */
export const uploadDriveResource = asyncHandler(async (req, res) => {
  const file = req.file;
  if (!file) throw ApiError.badRequest('Choose a PDF file to upload.');
  if (file.mimetype !== 'application/pdf' || file.buffer.subarray(0, 5).toString() !== '%PDF-') {
    throw ApiError.badRequest('Only valid PDF files are allowed.');
  }
  const drive = await PlacementDrive.findById(req.params.id);
  if (!drive) throw ApiError.notFound('That drive no longer exists.');
  fs.mkdirSync(DRIVE_RESOURCE_DIR, { recursive: true });
  const storagePath = path.join(DRIVE_RESOURCE_DIR, `${randomUUID()}.pdf`);
  fs.writeFileSync(storagePath, file.buffer, { flag: 'wx' });
  const previousPath = drive.resourcePdf?.storagePath;
  drive.resourcePdf = { fileName: path.basename(file.originalname), storagePath, sizeBytes: file.size, uploadedAt: new Date() };
  await drive.save();
  if (previousPath && path.resolve(previousPath).startsWith(`${DRIVE_RESOURCE_DIR}${path.sep}`)) fs.promises.unlink(previousPath).catch(() => {});
  ok(res, { resourcePdf: { fileName: drive.resourcePdf.fileName, sizeBytes: drive.resourcePdf.sizeBytes, uploadedAt: drive.resourcePdf.uploadedAt } });
});

/** GET /api/placement-drives/:id/resource — authenticated students can download the drive PDF. */
export const downloadDriveResource = asyncHandler(async (req, res) => {
  const drive = await PlacementDrive.findById(req.params.id).select('resourcePdf');
  if (!drive?.resourcePdf?.storagePath || !fs.existsSync(drive.resourcePdf.storagePath)) throw ApiError.notFound('No PDF resource is available for this drive.');
  res.download(drive.resourcePdf.storagePath, drive.resourcePdf.fileName || 'placement-resource.pdf');
});

/** GET /api/placement-drives?status=Active */
export const listDrives = asyncHandler(async (req, res) => {
  await ensureDriveSerials();
  const query = {};
  if (req.query.status) query.status = req.query.status;
  const drives = await PlacementDrive.find(query)
    .sort({ lastDateToApply: 1 })
    .populate('companyId', 'name logo slug')
    .lean();
  ok(res, drives.map(shape));
});

/** GET /api/placement-drives/:id */
export const getDrive = asyncHandler(async (req, res) => {
  const drive = await PlacementDrive.findById(req.params.id).populate('companyId', 'name logo slug website industry').lean();
  if (!drive) throw ApiError.notFound('That drive no longer exists.');
  ok(res, shape(drive));
});

export const applyToDrive = asyncHandler(async (req, res) => {
  const drive = await PlacementDrive.findOne({ _id: req.params.id, status: 'Active' });
  if (!drive || toApplyDeadline(drive.lastDateToApply) < new Date()) throw ApiError.notFound('This drive is closed.');
  const existing = await Application.findOne({ studentId: req.user._id, companyId: drive.companyId });
  if (existing?.driveId && String(existing.driveId) !== String(drive._id)) {
    throw new ApiError(409, 'ALREADY_APPLIED', 'You already have an application for another drive at this company.');
  }
  const application = existing || await Application.create({ studentId: req.user._id, companyId: drive.companyId, status: 'APPLIED', rosterStage: 'Round 1', rosterStageHistory: ['Round 1'], statusHistory: [{ status: 'APPLIED', changedBy: req.user._id }] });
  if (!application.rosterStage && application.status === 'APPLIED') application.rosterStage = 'Round 1';
  if (!application.rosterStageHistory?.length) application.rosterStageHistory = [application.rosterStage || 'Round 1'];
  if (!application.driveId || application.isModified('rosterStage')) {
    if (!application.driveId) application.driveId = drive._id;
    if (existing) application.statusHistory.push({ status: application.status, changedBy: req.user._id, note: 'Linked existing company application to this drive.' });
    await application.save();
  }
  const created = !existing;
  if (created) application.driveId = drive._id;
  for (const eventId of drive.generatedEventIds) {
    const event = await PlacementEvent.findById(eventId);
    if (event) await onEventUpdated(event);
  }
  ok(res, { applicationId: application._id, status: application.status, alreadyApplied: !created });
});

export const listDriveApplications = asyncHandler(async (req, res) => {
  const drive = await PlacementDrive.findById(req.params.id);
  if (!drive) throw ApiError.notFound('That drive no longer exists.');
  const rows = await Application.find({ driveId: drive._id }).populate('studentId', 'name email rollNumber mobileNumber branch batchYear').sort({ appliedAt: -1 }).lean();
  const linked = rows.map(a => {
    const currentStage = a.rosterStage || (a.status === 'APPLIED' ? 'Round 1' : a.status === 'FINAL_SELECTED' ? 'Selected' : a.status === 'REJECTED' ? 'Rejected' : 'Round 2');
    const stageHistory = a.rosterStageHistory?.length ? a.rosterStageHistory : [
      ...(a.statusHistory?.some(entry => entry.status === 'APPLIED') ? ['Round 1'] : []), currentStage
    ];
    return { id:String(a._id), studentId:a.studentId?._id, linked:true, name:a.studentId?.name || '', email:a.studentId?.email || '', enrollment:a.studentId?.rollNumber || '', phone:a.studentId?.mobileNumber || '', branch:a.rosterBranch || a.studentId?.branch || '', batchYear:a.rosterBatchYear || a.studentId?.batchYear || '', rosterBranch:a.rosterBranch || '', rosterBatchYear:a.rosterBatchYear || '', rosterStage:currentStage, stageHistory:[...new Set([...stageHistory, currentStage])], status:a.status, appliedAt:a.appliedAt };
  });
  const identityKeys = row => {
    const enrollment = String(row.enrollment || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
    const email = String(row.email || '').trim().toLowerCase();
    const phone = String(row.phone || '').replace(/\D/g, '');
    const keys = [];
    if (enrollment) keys.push(`roll:${enrollment}`);
    if (email) keys.push(`email:${email}`);
    if (phone) keys.push(`phone:${phone}`);
    if (!keys.length && row.name) keys.push(`name:${String(row.name).trim().toLowerCase()}|${String(row.batchYear || '')}`);
    return keys;
  };
  const linkedKeys = new Set(linked.flatMap(identityKeys));
  const imported = (drive.driveRoster || []).filter(row => !identityKeys(row).some(key => linkedKeys.has(key))).map(row => ({
    id:`roster:${row._id}`, rosterId:String(row._id), linked:false, name:row.name || '', email:row.email || '', enrollment:row.enrollment || '', phone:row.phone || '',
    branch:row.branch || '', batchYear:row.batchYear || '', rosterStage:row.stage || 'Round 1', stageHistory:[...new Set([...(row.stageHistory || []), row.stage || 'Round 1'])], status:'IMPORTED', importedAt:row.importedAt
  }));
  ok(res, [...linked, ...imported]);
});

/** POST /api/placement-drives/:id/roster — import Excel-exported CSV into a drive stage. */
export const importDriveRoster = asyncHandler(async (req, res) => {
  const drive = await PlacementDrive.findById(req.params.id);
  if (!drive) throw ApiError.notFound('That drive no longer exists.');
  const stage = String(req.body?.stage || '').trim();
  const roundMatch = /^Round ([1-9]\d*)$/.exec(stage);
  if (roundMatch && (Number(roundMatch[1]) < 2 || Number(roundMatch[1]) > Math.max(2, drive.totalRounds || 2))) {
    throw ApiError.badRequest(`This drive is configured for Round 1 through Round ${Math.max(2, drive.totalRounds || 2)}.`);
  }
  const status = stage === 'Selected' ? 'FINAL_SELECTED' : stage === 'Rejected' ? 'REJECTED' : stage === 'Round 1' || stage === 'Registered' ? 'APPLIED' : roundMatch ? (Number(roundMatch[1]) === 2 ? 'ASSESSMENT_SELECTED' : 'INTERVIEW_SELECTED') : null;
  if (!status) throw ApiError.badRequest('Choose Registered, Round 1 or a configured later round as the target stage.');
  const rosterStage = stage === 'Registered' ? 'Round 1' : stage;
  const entries = Array.isArray(req.body?.students) ? req.body.students.slice(0, 5000) : [];
  if (!entries.length) throw ApiError.badRequest('The spreadsheet did not contain any student rows.');
  const identityKeys = row => {
    const enrollment = String(row.enrollment || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    const email = String(row.email || '').trim().toLowerCase();
    const phone = String(row.phone || '').replace(/\D/g, '');
    const name = String(row.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const keys = [];
    if (enrollment) keys.push(`roll:${enrollment}`);
    if (email) keys.push(`email:${email}`);
    if (phone) keys.push(`phone:${phone}`);
    if (!keys.length && name) keys.push(`name:${name}|${String(row.batchYear || '').trim()}`);
    return keys;
  };
  const uniqueEntries = new Map();
  const incomingAliases = new Map();
  for (const row of entries) {
    const keys = identityKeys(row);
    if (!keys.length) continue;
    const identity = keys.map(key => incomingAliases.get(key)).find(Boolean) || keys[0];
    const existing = uniqueEntries.get(identity) || {};
    uniqueEntries.set(identity, { ...existing, ...row });
    keys.forEach(key => incomingAliases.set(key, identity));
  }
  if (!uniqueEntries.size) throw ApiError.badRequest('Include at least a student name, roll number, email, or phone column.');
  const rosterByKey = new Map();
  (drive.driveRoster || []).forEach(row => identityKeys(row).forEach(key => rosterByKey.set(key, row)));
  let added = 0, updated = 0;
  for (const [rosterKey, row] of uniqueEntries) {
    const existing = identityKeys(row).map(key => rosterByKey.get(key)).find(Boolean);
    const fields = {
      rosterKey:existing?.rosterKey || rosterKey,
      name:String(row.name || '').trim(),
      email:String(row.email || '').trim().toLowerCase(),
      enrollment:String(row.enrollment || '').trim(),
      phone:String(row.phone || '').trim(),
      branch:String(row.branch || '').trim().toUpperCase(),
      batchYear:String(row.batchYear || '').trim(),
      stage:rosterStage,
      stageHistory:[...new Set([...(existing?.stageHistory?.length ? existing.stageHistory : existing ? [existing.stage] : []), rosterStage])],
      importedAt:new Date()
    };
    if (existing) { Object.assign(existing, fields); updated++; }
    else { drive.driveRoster.push(fields); added++; }
    identityKeys(fields).forEach(key => rosterByKey.set(key, existing || drive.driveRoster[drive.driveRoster.length - 1]));
  }
  await drive.save();
  ok(res, { stage:rosterStage, imported:uniqueEntries.size, added, updated, duplicates:entries.length - uniqueEntries.size });
});

export const updateDriveRosterStage = asyncHandler(async (req, res) => {
  const drive = await PlacementDrive.findById(req.params.id);
  if (!drive) throw ApiError.notFound('That drive no longer exists.');
  const rosterRow = drive.driveRoster.id(req.params.rosterId);
  if (!rosterRow) throw ApiError.notFound('Imported roster row not found.');
  const stage = String(req.body?.stage || '').trim();
  const roundMatch = /^Round ([1-9]\d*)$/.exec(stage);
  const validRound = roundMatch && Number(roundMatch[1]) <= Math.max(2, drive.totalRounds || 2);
  if (!['Selected', 'Rejected'].includes(stage) && !validRound) throw ApiError.badRequest('Choose a configured round, Selected, or Rejected.');
  if (roundMatch && !drive.roundSchedule?.some(item => item.roundNumber === Number(roundMatch[1]) && item.scheduledAt)) {
    throw ApiError.badRequest(`Set a date for ${stage} before moving students into it.`);
  }
  rosterRow.stageHistory = [...new Set([...(rosterRow.stageHistory?.length ? rosterRow.stageHistory : [rosterRow.stage || 'Round 1']), stage])];
  rosterRow.stage = stage;
  await drive.save();
  ok(res, { rosterId:String(rosterRow._id), stage:rosterRow.stage });
});

export const updateApplicationStatus = asyncHandler(async (req, res) => {
  const application = await Application.findOne({ _id:req.params.applicationId, driveId:req.params.id }).populate('companyId');
  if (!application) throw ApiError.notFound('Application not found.');
  const allowed = ['APPLIED','SHORTLISTED','ASSESSMENT_SELECTED','INTERVIEW_SELECTED','FINAL_SELECTED','REJECTED'];
  const status = String(req.body.status || '').toUpperCase();
  if (!allowed.includes(status)) throw ApiError.badRequest('Invalid application status.');
  const targetStage = String(req.body.stage || '');
  const targetRound = /^Round ([1-9]\d*)$/.exec(targetStage);
  if (targetRound && targetStage !== application.rosterStage) {
    const drive = application.driveId ? await PlacementDrive.findById(application.driveId).select('totalRounds roundSchedule') : null;
    const roundNumber = Number(targetRound[1]);
    if (!drive || roundNumber > Math.max(2, drive.totalRounds || 2)) throw ApiError.badRequest('That round is not configured for this drive.');
    if (!drive.roundSchedule?.some(item => item.roundNumber === roundNumber && item.scheduledAt)) {
      throw ApiError.badRequest(`Set a date for ${targetStage} before moving students into it.`);
    }
  }
  if (status === application.status && (!req.body.stage || String(req.body.stage) === application.rosterStage)) {
    return ok(res, { id:application._id, status:application.status, stage:application.rosterStage, unchanged:true });
  }
  const statusChanged = status !== application.status;
  application.status = status;
  let nextStage = req.body.stage ? String(req.body.stage) : '';
  if (!nextStage && status === 'FINAL_SELECTED') nextStage = 'Selected';
  else if (!nextStage && status === 'REJECTED') nextStage = 'Rejected';
  else if (!nextStage && status === 'APPLIED') nextStage = 'Round 1';
  if (nextStage) {
    const currentStage = application.rosterStage || (application.statusHistory.some(entry => entry.status === 'APPLIED') ? 'Round 1' : '');
    const inferredHistory = application.statusHistory.some(entry => entry.status === 'APPLIED') ? ['Round 1'] : [];
    application.rosterStageHistory = [...new Set([...(application.rosterStageHistory?.length ? application.rosterStageHistory : [...inferredHistory, ...(currentStage ? [currentStage] : [])]), nextStage])];
    application.rosterStage = nextStage;
  }
  application.statusHistory.push({ status, changedBy:req.user._id, note:String(req.body.note || '') });
  await application.save();
  if (statusChanged) {
    try { await notifyStatusChange(application, req.body.note); }
    catch (error) { console.error(`[drive] status notification failed for application ${application._id}:`, error); }
  }
  ok(res, { id:application._id, status:application.status, stage:application.rosterStage });
});

/** POST /api/placement-drives/:id/round-schedule/:roundNumber — schedule a round for its shortlisted students. */
export const scheduleDriveRound = asyncHandler(async (req, res) => {
  const drive = await PlacementDrive.findById(req.params.id).populate('companyId', 'name');
  if (!drive) throw ApiError.notFound('That drive no longer exists.');
  const roundNumber = Number(req.params.roundNumber);
  if (!Number.isInteger(roundNumber) || roundNumber < 2 || roundNumber > Math.max(2, drive.totalRounds || 2)) {
    throw ApiError.badRequest('Choose a configured round after Round 1.');
  }
  const scheduledAt = toRoundStartDate(req.body?.date);
  if (!scheduledAt) throw ApiError.badRequest('Choose a valid date for this round.');
  if (scheduledAt <= new Date()) throw ApiError.badRequest('Choose a future date for this round.');
  const applicationIds = Array.isArray(req.body?.applicationIds) ? [...new Set(req.body.applicationIds.map(String))] : [];
  if (!applicationIds.length) throw ApiError.badRequest('Select at least one registered student for this round.');
  const applications = await Application.find({ _id:{ $in:applicationIds }, driveId:drive._id }).select('studentId').lean();
  if (applications.length !== applicationIds.length) throw ApiError.badRequest('The selected students do not belong to this drive. Refresh the applicant list and try again.');
  let schedule = drive.roundSchedule.find(item => item.roundNumber === roundNumber);
  let event = schedule?.eventId ? await PlacementEvent.findById(schedule.eventId) : null;
  let wasExisting = !!event;
  const eligibleStudentMap = new Map(applications.map(row => [String(row.studentId), row.studentId]));
  for (const studentId of event?.eligibleStudents || []) eligibleStudentMap.set(String(studentId), studentId);
  const eligibleStudents = [...eligibleStudentMap.values()];
  const title = `${drive.companyId.name} — Round ${roundNumber}`;
  if (event) {
    event.title = title;
    event.eventType = 'DRIVE';
    event.startDateTime = scheduledAt;
    event.location = drive.driveVenue || drive.location || '';
    event.description = `${drive.jobRole || 'Placement drive'} · Round ${roundNumber}`;
    event.round = { number:roundNumber, name:`Round ${roundNumber}` };
    event.eligibleStudents = eligibleStudents;
    event.audience = { mode:'ROSTER', requiredStatuses:[] };
    event.status = 'SCHEDULED';
    await event.save();
    schedule.scheduledAt = scheduledAt;
    await drive.save();
  } else {
    const eventData = {
      companyId:drive.companyId._id,
      driveId:drive._id,
      createdBy:req.user._id,
      title,
      eventType:'DRIVE',
      startDateTime:scheduledAt,
      location:drive.driveVenue || drive.location || '',
      description:`${drive.jobRole || 'Placement drive'} · Round ${roundNumber}`,
      round:{ number:roundNumber, name:`Round ${roundNumber}` },
      eligibleStudents,
      audience:{ mode:'ROSTER', requiredStatuses:[] },
      status:'SCHEDULED'
    };
    try {
      event = await PlacementEvent.create(eventData);
    } catch (error) {
      if (error?.code !== 11000) throw error;
      event = await PlacementEvent.findOne({ driveId:drive._id, eventType:'DRIVE', 'round.number':roundNumber });
      if (!event) throw error;
      wasExisting = true;
      Object.assign(event, eventData);
      await event.save();
    }
    if (schedule) { schedule.scheduledAt = scheduledAt; schedule.eventId = event._id; }
    else drive.roundSchedule.push({ roundNumber, scheduledAt, eventId:event._id });
    if (!drive.generatedEventIds.some(id => String(id) === String(event._id))) drive.generatedEventIds.push(event._id);
    await drive.save();
  }
  let audienceSync;
  try {
    audienceSync = wasExisting ? await onEligibilityChanged(event) : await onEventCreated(event);
  } catch (error) {
    // The round date/event is already saved. A reminder or calendar provider
    // failure must not prevent the caller from advancing the selected students.
    console.error(`[drive] round ${roundNumber} audience sync failed for drive ${drive._id}:`, error);
    audienceSync = { google: { error:error.message || 'Google Calendar sync failed' } };
  }
  ok(res, { roundNumber, scheduledAt, eventId:event._id, studentCount:eligibleStudents.length, calendarSync:audienceSync?.google || null });
});

export const notifyDriveApplicants = asyncHandler(async (req, res) => {
  const drive = await PlacementDrive.findById(req.params.id).populate('companyId', 'name');
  if (!drive) throw ApiError.notFound('That drive no longer exists.');
  const message = String(req.body.message || '').trim();
  if (!message) throw ApiError.badRequest('Notification message is required.');
  const wanted = Array.isArray(req.body.applicationIds) ? req.body.applicationIds : null;
  const filter = { driveId: drive._id, status: { $ne: 'REJECTED' } };
  if (wanted) filter._id = { $in: wanted };
  const applications = await Application.find(filter).select('studentId');
  const now = new Date();
  const docs = applications.map(a => ({ studentId:a.studentId, companyId:drive.companyId._id, driveId:drive._id, type:'GENERAL', title:`${drive.companyId.name} placement update`, message, scheduledAt:now, sentAt:now, status:'SENT', channels:{inApp:'SENT',push:'PENDING'} }));
  const result = await createMany(docs);
  await pushImmediately(result.docs);
  ok(res, { notified:result.inserted });
});

export const listDriveNotifications = asyncHandler(async (req, res) => {
  const drive = await PlacementDrive.findById(req.params.id);
  if (!drive) throw ApiError.notFound('That drive no longer exists.');
  // Announcements go to every registered student, including those who have
  // not applied. Stage updates are also part of the admin's sent history.
  const rows = await Notification.find({
    $or: [
      { driveId: drive._id },
      { driveId: null, companyId: drive.companyId }
    ],
    type: { $in: ['GENERAL', 'INTERVIEW_SHORTLISTED', 'FINAL_SELECTION', 'RESULT'] },
    status: 'SENT'
  }).sort({ sentAt: -1 }).limit(1000).select('title message type sentAt scheduledAt').lean();

  // Notifications are stored per recipient. Collapse a fan-out into one
  // history row per message/time window and show the recipient count.
  const grouped = new Map();
  for (const row of rows) {
    const timestamp = row.sentAt || row.scheduledAt;
    const minute = Math.floor(new Date(timestamp).getTime() / 60000);
    const key = `${row.type}|${row.title}|${row.message}|${minute}`;
    const item = grouped.get(key) || {
      title: row.title,
      message: row.message,
      type: row.type,
      recipients: 0,
      sentAt: timestamp
    };
    item.recipients += 1;
    grouped.set(key, item);
  }
  ok(res, [...grouped.values()].sort((a, b) => new Date(b.sentAt) - new Date(a.sentAt)));
});

/**
 * POST /api/placement-drives — PROVISIONAL, admin-gated.
 * Exists so the Admin team has a working contract; they own the real
 * creation UI. The important part to preserve if this controller is
 * replaced: generate PlacementEvent rows with driveId set and route them
 * through audienceSyncService so reminders/push/Google stay wired up.
 */
export const createDrive = asyncHandler(async (req, res) => {
  const creationRequestId = String(req.body?.creationRequestId || '').trim();
  if (!creationRequestId || creationRequestId.length > 100) {
    throw ApiError.badRequest('Refresh the form and try again.');
  }
  const alreadyCreated = await PlacementDrive.findOne({ createdBy: req.user._id, creationRequestId })
    .populate('companyId', 'name logo slug');
  if (alreadyCreated) return ok(res, shape(alreadyCreated));

  const { companyName, lastDateToApply, examDate, location, salary, bondDetails, description, applyUrl, formUrl,
    jobRole, position, designation, employmentType, payType, stipend, openings, duration, ppo,
    eligibleBranches, branches, eligibleBatch, batch, driveVenue, driveTime, assessmentMode,
    assessmentDetails, totalRounds, roundSchedule, process, eligibility, applicationDeadline } = req.body;
  const deadline = lastDateToApply || applicationDeadline;
  const applicationUrl = applyUrl || formUrl;
  if (!companyName || !deadline) {
    throw ApiError.badRequest('companyName and lastDateToApply are required.');
  }
  const applyDeadline = toApplyDeadline(deadline);
  if (Number.isNaN(applyDeadline.getTime())) throw ApiError.badRequest('Enter a valid last date to apply.');
  const configuredRounds = Math.max(2, Math.min(20, Number(totalRounds) || 2));
  const scheduleRows = Array.isArray(roundSchedule) ? roundSchedule : [];
  const roundOneDate = examDate ? toDriveStartDate(examDate, driveTime) : null;
  if (!roundOneDate || Number.isNaN(roundOneDate.getTime())) throw ApiError.badRequest('Exam / Round 1 date is required.');
  if (roundOneDate <= new Date()) throw ApiError.badRequest('Round 1 date must be in the future.');
  const initialRoundSchedule = [{ roundNumber:1, scheduledAt:roundOneDate, eventId:null }];
  for (let roundNumber = 2; roundNumber <= configuredRounds; roundNumber++) {
    const rawDate = scheduleRows.find(item => Number(item.roundNumber) === roundNumber)?.date;
    if (!rawDate) continue;
    const scheduledAt = toRoundStartDate(rawDate);
    if (!scheduledAt) throw ApiError.badRequest(`Enter a valid date for Round ${roundNumber}.`);
    if (scheduledAt <= new Date()) throw ApiError.badRequest(`Round ${roundNumber} date must be in the future.`);
    initialRoundSchedule.push({ roundNumber, scheduledAt, eventId:null });
  }

  const company = await findOrCreateCompany(companyName);
  const serialNumber = await allocateDriveSerial();
  let drive;
  try {
    drive = await PlacementDrive.create({
    serialNumber,
    creationRequestId,
    companyId: company._id,
    lastDateToApply: applyDeadline, examDate, location, salary, bondDetails, description, applyUrl: applicationUrl,
    jobRole: jobRole || position, designation, employmentType, payType, stipend, openings, duration, ppo,
    eligibleBranches: eligibleBranches || branches, eligibleBatch: eligibleBatch || batch, driveVenue,
    driveTime, assessmentMode, assessmentDetails: assessmentDetails || process, totalRounds:configuredRounds,
    roundSchedule:initialRoundSchedule,
    eligibility,
    createdBy: req.user._id
    });
  } catch (error) {
    // Two requests can arrive before the first response reaches the browser.
    // The unique index ensures only one drive is created for this submission.
    if (error?.code === 11000) {
      const duplicate = await PlacementDrive.findOne({ createdBy: req.user._id, creationRequestId })
        .populate('companyId', 'name logo slug');
      if (duplicate) return ok(res, shape(duplicate));
    }
    throw error;
  }

  // Open to everyone — this is a pre-screening listing, not a funnel stage.
  const eventDefs = [
    {
      title: `${company.name} — Application closes`,
      eventType: 'APPLICATION_DEADLINE',
      startDateTime: applyDeadline
    },
    {
      title:`${company.name} — Round 1 · Exam / Online Assessment`,
      eventType:'EXAM',
      startDateTime:roundOneDate,
      round:{ number:1, name:'Round 1' },
      audience:{ mode:'STATUS', requiredStatuses:['APPLIED'] },
      location:driveVenue || location,
      description:`${jobRole || position || 'Placement drive'} · Round 1`
    }
  ];

  const createdEvents = [];
  for (const def of eventDefs) {
    const event = await PlacementEvent.create({
      companyId: company._id,
      driveId: drive._id,
      createdBy: req.user._id,
      location,
      description,
      audience: { mode: 'ALL', requiredStatuses: [] },
      ...def
    });
    try {
      await onEventCreated(event);
    } catch (error) {
      // The drive and event are already saved. A reminder or calendar sync
      // outage should not make the admin form report that creation failed.
      console.error(`[placement-drives] event sync failed for ${event._id}:`, error.message);
    }
    createdEvents.push(event._id);
  }

  drive.generatedEventIds = createdEvents;
  const roundOneEvent = await PlacementEvent.findById(createdEvents[createdEvents.length - 1]);
  const roundOneSchedule = drive.roundSchedule.find(item => item.roundNumber === 1);
  if (roundOneSchedule && roundOneEvent) roundOneSchedule.eventId = roundOneEvent._id;
  await drive.save();

  try {
    await notifyNewDrive(drive, company);
  } catch (error) {
    console.error(`[notifications] new drive announcement failed for ${drive._id}:`, error.message);
  }

  ok(res, { ...shape({ ...drive.toObject(), companyId: company }), eventIds: createdEvents });
});

/** PATCH /api/placement-drives/:id — PROVISIONAL, admin-gated. Patches generated events in place, never duplicates. */
export const updateDrive = asyncHandler(async (req, res) => {
  const drive = await PlacementDrive.findById(req.params.id);
  if (!drive) throw ApiError.notFound('That drive no longer exists.');

  const aliases = { formUrl: 'applyUrl', position: 'jobRole', branches: 'eligibleBranches', batch: 'eligibleBatch', process: 'assessmentDetails', applicationDeadline: 'lastDateToApply' };
  if (typeof req.body.companyName === 'string' && req.body.companyName.trim()) drive.companyId = (await findOrCreateCompany(req.body.companyName))._id;
  const editable = ['status', 'lastDateToApply', 'examDate', 'location', 'salary', 'bondDetails', 'description', 'applyUrl',
    'jobRole', 'designation', 'employmentType', 'payType', 'stipend', 'openings', 'duration', 'ppo',
    'eligibleBranches', 'eligibleBatch', 'driveVenue', 'driveTime', 'assessmentMode', 'assessmentDetails', 'totalRounds'];
  for (const key of editable) if (key in req.body) drive[key] = key === 'lastDateToApply' ? toApplyDeadline(req.body[key]) : req.body[key];
  for (const [source, target] of Object.entries(aliases)) if (source in req.body) drive[target] = target === 'lastDateToApply' ? toApplyDeadline(req.body[source]) : req.body[source];
  if (Number.isNaN(new Date(drive.lastDateToApply).getTime())) throw ApiError.badRequest('Enter a valid last date to apply.');
  if ('examDate' in req.body || 'driveTime' in req.body) {
    if (!drive.examDate || Number.isNaN(new Date(drive.examDate).getTime())) throw ApiError.badRequest('Exam / Round 1 date is required.');
    const roundOne = drive.roundSchedule.find(item => item.roundNumber === 1);
    if (roundOne) roundOne.scheduledAt = toDriveStartDate(drive.examDate, drive.driveTime);
  }
  if ('status' in req.body && req.body.status === 'closed') drive.status = 'Closed';
  if ('status' in req.body && req.body.status === 'published') drive.status = 'Active';
  await drive.save();

  if (drive.status === 'Closed') {
    for (const eventId of drive.generatedEventIds) {
      const event = await PlacementEvent.findByIdAndUpdate(eventId, { $set: { status: 'CANCELLED' } }, { new: true });
      if (event) await onEventCancelled(event);
    }
  } else {
    for (const eventId of drive.generatedEventIds) {
      const event = await PlacementEvent.findById(eventId);
      if (!event) continue;
      if (event.eventType === 'APPLICATION_DEADLINE') event.startDateTime = drive.lastDateToApply;
      if (event.eventType === 'EXAM' && drive.examDate) event.startDateTime = toDriveStartDate(drive.examDate, drive.driveTime);
      if (event.round?.number) {
        const scheduled = drive.roundSchedule.find(item => item.roundNumber === event.round.number);
        if (scheduled?.scheduledAt) event.startDateTime = scheduled.scheduledAt;
        event.location = drive.driveVenue || drive.location;
        event.description = `${drive.jobRole || 'Placement drive'} · Round ${event.round.number}`;
      } else {
        event.location = drive.location;
        event.description = drive.description;
      }
      await event.save();
      await onEventUpdated(event);
    }
  }

  ok(res, { updated: true });
});
