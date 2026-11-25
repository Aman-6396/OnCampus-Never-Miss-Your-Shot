import mongoose from 'mongoose';

/**
 * Deliberately does NOT duplicate fields already on User:
 *   enrollmentNumber → User.rollNumber
 *   collegeCgpa       → User.cgpa
 *   collegePassingYear → User.batchYear
 * profileController merges both documents into one response/request shape
 * so the client never has to know the split exists, while the database
 * never holds the same fact in two places that could drift apart.
 */
const profileSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },

    firstName: { type: String, default: '' },
    lastName: { type: String, default: '' },
    phone: { type: String, default: '' },

    // Academics not already covered by User (branch/batchYear/cgpa)
    collegeName: { type: String, default: '' },
    universityName: { type: String, default: '' },
    twelfthPercentage: { type: String, default: '' },
    twelfthPassingYear: { type: String, default: '' },
    twelfthSchoolName: { type: String, default: '' },
    tenthPercentage: { type: String, default: '' },
    tenthPassingYear: { type: String, default: '' },
    tenthSchoolName: { type: String, default: '' },

    linkedinLink: { type: String, default: '' },
    githubLink: { type: String, default: '' },
    codingProfileLink: { type: String, default: '' },
    additionalSocial: [{ platform: String, url: String }],

    workExperience: [{ company: String, position: String, description: String }],
    additionalEducation: [{ degree: String, score: String, year: String }],

    // Resume lives on disk (server/uploads/resumes/); only metadata here.
    resume: {
      fileName: { type: String, default: '' },
      mimeType: { type: String, default: '' },
      sizeBytes: { type: Number, default: 0 },
      storagePath: { type: String, default: '', select: false }, // never sent to the client
      uploadedAt: { type: Date, default: null }
    }
  },
  { timestamps: true }
);

export default mongoose.model('Profile', profileSchema);
