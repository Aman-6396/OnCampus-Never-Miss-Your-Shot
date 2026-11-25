import multer from 'multer';
import { previewFromPdf, confirmEligibility } from '../services/pdfEligibilityService.js';
import { ApiError, asyncHandler, ok } from '../utils/ApiError.js';

/**
 * PROVISIONAL — this controller exists so the Admin team has a working
 * contract to build against on day one, not because Admin UI is this
 * module's responsibility. The Admin developers (members 3 & 4) own the
 * actual upload screen, review UX and confirmation flow; they should feel
 * free to replace this controller entirely as long as they keep calling
 * pdfEligibilityService.confirmEligibility (or an equivalent that routes
 * through audienceSyncService.onEligibilityChanged) as the final write step.
 *
 * Contract:
 *   POST   /api/admin/eligibility/preview   multipart/form-data, field "file" (PDF)
 *          → { matched: [...], unmatched: [...], total }
 *   POST   /api/admin/eligibility/confirm   { eventId, studentIds: [...] }
 *          → { event, reminders, google }
 */

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (_req, file, cb) => {
    if (file.mimetype !== 'application/pdf') return cb(ApiError.badRequest('Upload a PDF file.'));
    cb(null, true);
  }
});

export const preview = asyncHandler(async (req, res) => {
  if (!req.file) throw ApiError.badRequest('Attach a PDF file under the "file" field.');
  const result = await previewFromPdf(req.file.buffer);
  ok(res, result);
});

export const confirm = asyncHandler(async (req, res) => {
  const { eventId, studentIds } = req.body;
  if (!eventId || !Array.isArray(studentIds)) {
    throw ApiError.badRequest('Provide eventId and a studentIds array.');
  }
  const result = await confirmEligibility(eventId, studentIds);
  ok(res, result);
});
