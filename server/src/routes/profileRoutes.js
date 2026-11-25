import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import {
  getMyProfile, updateMyProfile, resumeUpload, uploadResume, downloadResume,
  resumeParseUpload, parseResume
} from '../controllers/profileController.js';

const router = Router();
router.use(auth);
router.get('/me', getMyProfile);
router.put('/me', updateMyProfile);
router.post('/me/resume', resumeUpload.single('resume'), uploadResume);
router.post('/me/resume/parse', resumeParseUpload.single('resume'), parseResume);
router.get('/me/resume', downloadResume);
export default router;
