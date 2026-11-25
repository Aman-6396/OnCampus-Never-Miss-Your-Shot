import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import {
  status, authUrl, callback, pushEvent, syncAll, disconnect
} from '../controllers/googleCalendarController.js';

const router = Router();
// The callback is hit by Google's redirect, so it carries state instead of a bearer token.
router.get('/callback', callback);

router.use(auth);
router.get('/status', status);
router.get('/auth-url', authUrl);
router.post('/events/:eventId', pushEvent);
router.post('/sync', syncAll);
router.delete('/disconnect', disconnect);
router.post('/disconnect', disconnect); // alias — some clients/specs use POST
export default router;
