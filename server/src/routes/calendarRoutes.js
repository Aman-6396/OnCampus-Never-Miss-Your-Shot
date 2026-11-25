import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { listEvents, getEvent } from '../controllers/calendarController.js';

const router = Router();
router.use(auth);
router.get('/events', listEvents);
router.get('/events/:id', getEvent);
export default router;
