import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import {
  listCompanies, getCompany, getHistory, getRounds
} from '../controllers/companyController.js';
import { getCompanyQuestions, submitQuestion } from '../controllers/questionController.js';

const router = Router();
router.use(auth);
router.get('/', listCompanies);
router.get('/:id', getCompany);
router.get('/:id/history', getHistory);
router.get('/:id/rounds', getRounds);
router.get('/:id/questions', getCompanyQuestions);
router.post('/:companyId/questions', submitQuestion);
export default router;
