import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import {
  subscribe, unsubscribe, getPreferences, updatePreferences, vapidPublicKey
} from '../controllers/pushController.js';

const router = Router();
router.get('/push/vapid-public-key', vapidPublicKey); // public: needed before the user has a session-worthy reason to auth

router.use(auth);
router.post('/push/subscribe', subscribe);
router.delete('/push/subscribe', unsubscribe);
router.get('/preferences', getPreferences);
router.patch('/preferences', updatePreferences);
export default router;
