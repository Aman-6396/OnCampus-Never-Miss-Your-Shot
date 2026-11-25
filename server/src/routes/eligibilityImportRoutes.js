import { Router } from 'express';
import { auth, requireRole } from '../middleware/auth.js';
import { upload, preview, confirm } from '../controllers/eligibilityImportController.js';

// PROVISIONAL — see controller header. Mounted separately from the User
// Portal's own routes so it's obvious this belongs to the Admin integration
// surface, not to calendarRoutes/companyRoutes/etc.
const router = Router();
router.use(auth, requireRole('admin'));
router.post('/preview', upload.single('file'), preview);
router.post('/confirm', confirm);
export default router;
