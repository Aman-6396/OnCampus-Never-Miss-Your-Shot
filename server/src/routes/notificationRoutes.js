import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import {
  listNotifications, markRead, markAllRead, unreadCount
} from '../controllers/notificationController.js';

const router = Router();
router.use(auth);
router.get('/', listNotifications);
router.get('/unread-count', unreadCount);
router.patch('/read-all', markAllRead);
router.patch('/:id/read', markRead);
export default router;
