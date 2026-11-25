import { Router } from 'express';
import { auth, requireRole } from '../middleware/auth.js';
import { listStudents, listPendingQuestions, reviewQuestion, listAdminNotifications, sendAdminNotification } from '../controllers/adminController.js';

const router = Router();
router.use(auth, requireRole('admin'));
router.get('/students', listStudents);
router.get('/notifications', listAdminNotifications);
router.post('/notifications', sendAdminNotification);
router.get('/questions/pending', listPendingQuestions);
router.patch('/questions/:questionId/review', reviewQuestion);

export default router;
