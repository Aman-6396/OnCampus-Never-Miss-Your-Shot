import { Router } from 'express';
import authRoutes from './authRoutes.js';
import calendarRoutes from './calendarRoutes.js';
import notificationRoutes from './notificationRoutes.js';
import companyRoutes from './companyRoutes.js';
import questionRoutes from './questionRoutes.js';
import googleRoutes from './googleRoutes.js';
import pushRoutes from './pushRoutes.js';
import eligibilityImportRoutes from './eligibilityImportRoutes.js';
import profileRoutes from './profileRoutes.js';
import placementDriveRoutes from './placementDriveRoutes.js';
import adminRoutes from './adminRoutes.js';

const router = Router();
router.get('/health', (_req, res) => res.json({ success: true, data: { status: 'up' } }));
router.use('/auth', authRoutes);
router.use('/calendar', calendarRoutes);
router.use('/notifications', notificationRoutes);
// Push subscription + preference endpoints live under the same /notifications
// prefix as the spec's routes (POST /api/notifications/push/subscribe, etc.)
// but stay in their own controller/router per the requested file structure.
router.use('/notifications', pushRoutes);
router.use('/companies', companyRoutes);
router.use('/questions', questionRoutes);
router.use('/google', googleRoutes);
router.use('/profile', profileRoutes);
router.use('/placement-drives', placementDriveRoutes);
router.use('/admin', adminRoutes);
// Provisional Admin integration surface — see eligibilityImportController.js.
router.use('/admin/eligibility', eligibilityImportRoutes);
export default router;
