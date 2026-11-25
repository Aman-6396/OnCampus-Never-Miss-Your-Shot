import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Resolved relative to the server root (server/uploads/resumes), not the
// container's cwd, so it works the same whether started from server/ or elsewhere.
export const RESUME_UPLOAD_DIR =
  process.env.RESUME_UPLOAD_DIR || path.join(__dirname, '..', '..', 'uploads', 'resumes');

export function ensureUploadDirs() {
  fs.mkdirSync(RESUME_UPLOAD_DIR, { recursive: true });
}
