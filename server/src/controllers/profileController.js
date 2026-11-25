import fs from "fs";
import path from "path";
import multer from "multer";
import { PDFParse } from "pdf-parse";
import User from "../models/User.js";
import Profile from "../models/Profile.js";
import { RESUME_UPLOAD_DIR } from "../config/uploads.js";
import { ApiError, asyncHandler, ok } from "../utils/ApiError.js";

/**
 * Profile is split across two collections (see models/Profile.js), but this
 * controller is the only place that has to know that — every response and
 * every accepted request body uses one flat, merged shape.
 */

const USER_EDITABLE_FIELDS = ["rollNumber", "branch", "batchYear", "cgpa"];
const BRANCH_OPTIONS = ["CSE", "IT", "AIDS", "AIML", "EEE"];
const PROFILE_FIELDS = [
  "firstName",
  "lastName",
  "phone",
  "collegeName",
  "universityName",
  "twelfthPercentage",
  "twelfthPassingYear",
  "twelfthSchoolName",
  "tenthPercentage",
  "tenthPassingYear",
  "tenthSchoolName",
  "linkedinLink",
  "githubLink",
  "codingProfileLink",
  "additionalSocial",
  "workExperience",
  "additionalEducation",
];

const validHttpUrl = (value) => {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    return ["http:", "https:"].includes(new URL(value.trim()).protocol);
  } catch {
    return false;
  }
};

function mergeForClient(user, profile) {
  const nameParts = String(user.name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return {
    // Email remains login identity; the profile name is mirrored back to User on save.
    name: user.name,
    email: user.email,
    rollNumber: user.rollNumber || "",
    branch: user.branch || "",
    batchYear: user.batchYear || null,
    cgpa: user.cgpa ?? null,

    // From Profile
    firstName: profile?.firstName || nameParts[0] || "",
    lastName: profile?.lastName || nameParts.slice(1).join(" "),
    phone: user.mobileNumber || profile?.phone || "",
    phoneVerified: !!user.mobileVerifiedAt,
    collegeName: profile?.collegeName || "",
    universityName: profile?.universityName || "",
    twelfthPercentage: profile?.twelfthPercentage || "",
    twelfthPassingYear: profile?.twelfthPassingYear || "",
    twelfthSchoolName: profile?.twelfthSchoolName || "",
    tenthPercentage: profile?.tenthPercentage || "",
    tenthPassingYear: profile?.tenthPassingYear || "",
    tenthSchoolName: profile?.tenthSchoolName || "",
    linkedinLink: profile?.linkedinLink || "",
    githubLink: profile?.githubLink || "",
    codingProfileLink: profile?.codingProfileLink || "",
    additionalSocial: profile?.additionalSocial || [],
    workExperience: profile?.workExperience || [],
    additionalEducation: profile?.additionalEducation || [],
    resume: profile?.resume?.fileName
      ? {
          fileName: profile.resume.fileName,
          uploadedAt: profile.resume.uploadedAt,
          sizeBytes: profile.resume.sizeBytes,
        }
      : null,
  };
}

/** GET /api/profile/me — identity always from req.user, never from a param. */
export const getMyProfile = asyncHandler(async (req, res) => {
  const profile = await Profile.findOne({ userId: req.user._id }).lean();
  ok(res, mergeForClient(req.user, profile));
});

/** PUT /api/profile/me — splits the flat body across User/Profile; never touches role, email, _id. */
export const updateMyProfile = asyncHandler(async (req, res) => {
  const body = req.body || {};

  const [currentUser, existingProfile] = await Promise.all([
    User.findById(req.user._id),
    Profile.findOne({ userId: req.user._id })
      .select("+resume.storagePath")
      .lean(),
  ]);
  const socialFields = ["linkedinLink", "githubLink", "codingProfileLink"];
  const hasSocialUrl = socialFields.some((key) => validHttpUrl(body[key]));
  const validationErrors = {};
  if (!String(body.firstName || "").trim())
    validationErrors.firstName = "Enter your first name.";
  if (!String(body.lastName || "").trim())
    validationErrors.lastName = "Enter your last name.";
  if (!currentUser?.email)
    validationErrors.email = "Your account email is missing.";
  if (!String(body.rollNumber || "").trim())
    validationErrors.rollNumber = "Enter your enrollment number.";
  if (
    body.cgpa === "" ||
    body.cgpa == null ||
    !Number.isFinite(Number(body.cgpa)) ||
    Number(body.cgpa) < 0 ||
    Number(body.cgpa) > 10
  )
    validationErrors.cgpa = "Enter your college CGPA from 0 to 10.";
  if (
    !Number.isInteger(Number(body.batchYear)) ||
    Number(body.batchYear) < 2024 ||
    Number(body.batchYear) > 2028
  )
    validationErrors.batchYear = "Choose your passing batch from 2024 to 2028.";
  if (
    !BRANCH_OPTIONS.includes(
      String(body.branch || "")
        .trim()
        .toUpperCase(),
    )
  )
    validationErrors.branch = "Choose CSE, IT, AIDS, AIML, or EEE.";
  if (!String(body.collegeName || "").trim())
    validationErrors.collegeName = "Enter your college name.";
  if (!String(body.universityName || "").trim())
    validationErrors.universityName = "Enter your university name.";
  if (!hasSocialUrl)
    validationErrors.linkedinLink =
      "Add at least one valid social profile URL.";
  if (!existingProfile?.resume?.fileName)
    validationErrors.resume = "Upload your resume before saving your profile.";
  if (Object.keys(validationErrors).length) {
    throw ApiError.badRequest(
      "Complete the required profile fields.",
      validationErrors,
    );
  }

  const userPatch = {};
  for (const key of USER_EDITABLE_FIELDS) {
    if (key in body) userPatch[key] = body[key];
  }
  userPatch.branch = String(body.branch).trim().toUpperCase();
  userPatch.name =
    `${String(body.firstName).trim()} ${String(body.lastName).trim()}`.trim();

  const profilePatch = {};
  for (const key of PROFILE_FIELDS) {
    if (key in body) profilePatch[key] = body[key];
  }
  if (currentUser.mobileNumber) profilePatch.phone = currentUser.mobileNumber;

  const [user, profile] = await Promise.all([
    Object.keys(userPatch).length
      ? User.findByIdAndUpdate(req.user._id, { $set: userPatch }, { new: true })
      : req.user,
    Profile.findOneAndUpdate(
      { userId: req.user._id },
      { $set: profilePatch, $setOnInsert: { userId: req.user._id } },
      { new: true, upsert: true, runValidators: true },
    ),
  ]);

  ok(res, mergeForClient(user, profile));
});

// --- Resume -----------------------------------------------------------

export const resumeUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, RESUME_UPLOAD_DIR),
    filename: (req, file, cb) => {
      // Keyed on the authenticated user, never on anything client-supplied,
      // so one student can never overwrite or guess another's resume path.
      cb(null, `${req.user._id}${path.extname(file.originalname) || ".pdf"}`);
    },
  }),
  limits: { fileSize: 8 * 1024 * 1024 }, // 8MB
  fileFilter: (_req, file, cb) => {
    if (file.mimetype !== "application/pdf")
      return cb(ApiError.badRequest("Resume must be a PDF."));
    cb(null, true);
  },
});

const resumeParseUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) =>
    file.mimetype === "application/pdf"
      ? cb(null, true)
      : cb(ApiError.badRequest("Resume must be a PDF.")),
});

export { resumeParseUpload };

/** POST /api/profile/me/resume/parse — extracts text without changing profile data. */
export const parseResume = asyncHandler(async (req, res) => {
  let bytes = req.file?.buffer;
  if (!bytes) {
    const profile = await Profile.findOne({ userId: req.user._id })
      .select("+resume.storagePath")
      .lean();
    const storagePath = profile?.resume?.storagePath;
    if (!storagePath || !fs.existsSync(storagePath))
      throw ApiError.notFound("Upload a resume before parsing it.");
    bytes = fs.readFileSync(storagePath);
  }
  let parser;
  try {
    parser = new PDFParse({ data: bytes });
    const result = await parser.getText();
    ok(res, { text: result.text || "" });
  } catch {
    throw ApiError.badRequest(
      "This PDF could not be read. Try another file or fill in the fields manually.",
    );
  } finally {
    await parser?.destroy().catch(() => {});
  }
});

/** POST /api/profile/me/resume */
export const uploadResume = asyncHandler(async (req, res) => {
  if (!req.file)
    throw ApiError.badRequest('Attach a PDF under the "resume" field.');

  const existing = await Profile.findOne({ userId: req.user._id })
    .select("resume.storagePath")
    .lean();
  const oldPath = existing?.resume?.storagePath;

  const profile = await Profile.findOneAndUpdate(
    { userId: req.user._id },
    {
      $set: {
        resume: {
          fileName: req.file.originalname,
          mimeType: req.file.mimetype,
          sizeBytes: req.file.size,
          storagePath: req.file.path,
          uploadedAt: new Date(),
        },
      },
      $setOnInsert: { userId: req.user._id },
    },
    { new: true, upsert: true },
  );

  // Clean up the previous file only after the new one is safely recorded.
  if (oldPath && oldPath !== req.file.path && fs.existsSync(oldPath)) {
    fs.unlink(oldPath, () => {});
  }

  ok(res, {
    fileName: profile.resume.fileName,
    uploadedAt: profile.resume.uploadedAt,
    sizeBytes: profile.resume.sizeBytes,
  });
});

/** GET /api/profile/me/resume — streams only the authenticated user's own file. */
export const downloadResume = asyncHandler(async (req, res) => {
  const profile = await Profile.findOne({ userId: req.user._id })
    .select("+resume.storagePath")
    .lean();
  const storagePath = profile?.resume?.storagePath;
  if (!storagePath || !fs.existsSync(storagePath)) {
    throw ApiError.notFound("No resume on file yet.");
  }
  res.setHeader("Content-Type", profile.resume.mimeType || "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${profile.resume.fileName || "resume.pdf"}"`,
  );
  fs.createReadStream(storagePath).pipe(res);
});
