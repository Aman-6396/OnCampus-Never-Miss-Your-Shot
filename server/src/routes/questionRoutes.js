import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { listQuestions } from '../controllers/questionController.js';

const router = Router();
router.use(auth);
router.get('/', listQuestions);
export default router;
