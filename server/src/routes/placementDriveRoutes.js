import { Router } from 'express';
import multer from 'multer';
import { auth, requireRole } from '../middleware/auth.js';
import { listDrives, getDrive, createDrive, updateDrive, applyToDrive, listDriveApplications, updateApplicationStatus, notifyDriveApplicants, listDriveNotifications, uploadDriveResource, downloadDriveResource, importDriveRoster, updateDriveRosterStage, scheduleDriveRound } from '../controllers/placementDriveController.js';

const router = Router();
const resourceUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 }, fileFilter: (_req, file, done) => file.mimetype === 'application/pdf' ? done(null, true) : done(new Error('Only PDF files are allowed.')) });
router.use(auth);
router.get('/', listDrives);
router.get('/:id', getDrive);
router.get('/:id/resource', downloadDriveResource);
router.post('/:id/resource', requireRole('admin'), resourceUpload.single('resource'), uploadDriveResource);
router.post('/:id/apply', requireRole('student'), applyToDrive);
router.get('/:id/applications', requireRole('admin'), listDriveApplications);
router.post('/:id/roster', requireRole('admin'), importDriveRoster);
router.patch('/:id/roster/:rosterId', requireRole('admin'), updateDriveRosterStage);
router.post('/:id/round-schedule/:roundNumber', requireRole('admin'), scheduleDriveRound);
router.patch('/:id/applications/:applicationId', requireRole('admin'), updateApplicationStatus);
router.get('/:id/notifications', requireRole('admin'), listDriveNotifications);
router.post('/:id/notifications', requireRole('admin'), notifyDriveApplicants);
// PROVISIONAL — see controller header. Admin-gated.
router.post('/', requireRole('admin'), createDrive);
router.patch('/:id', requireRole('admin'), updateDrive);
export default router;
