import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { connectDB } from '../config/db.js';
import { RESUME_UPLOAD_DIR, ensureUploadDirs } from '../config/uploads.js';
import User from '../models/User.js';
import Profile from '../models/Profile.js';
import Company from '../models/Company.js';
import Application from '../models/Application.js';
import PlacementDrive from '../models/PlacementDrive.js';
import PlacementEvent from '../models/PlacementEvent.js';

/**
 * One-off import of the legacy student portal's data (database "studentDB":
 * collections students / profiles / jobs) into the unified OnCampus schema.
 *
 *   node src/seed/migrate-legacy.js                       # DRY RUN — reports, writes nothing
 *   node src/seed/migrate-legacy.js --apply               # performs the import
 *   node src/seed/migrate-legacy.js --legacy-uri=mongodb://host:27017/studentDB --apply
 *
 * Safe to run more than once: users are matched by email, profiles upserted by
 * userId, drives matched by company + deadline + apply URL, applications by
 * (student, company). Nothing in either database is deleted.
 *
 * What it does NOT do:
 *   - It cannot recover a resume that the legacy app stored as a remote URL
 *     (only inline base64 can be converted to a file); those are reported.
 *   - It does not carry over the legacy OTP/"isVerified" state — verification
 *     is not part of the unified auth model.
 */

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const APPLY = process.argv.includes('--apply');
const LEGACY_URI = arg('legacy-uri') || 'mongodb://127.0.0.1:27017/studentDB';

const stats = {
  students: 0, usersCreated: 0, usersExisting: 0, profilesWritten: 0,
  resumesConverted: 0, resumesSkipped: [], applications: 0,
  jobs: 0, drivesCreated: 0, drivesExisting: 0, eventsCreated: 0, warnings: []
};

const looksHashed = (pw) => /^\$2[aby]\$\d{2}\$/.test(pw || '');
const norm = (s) => String(s ?? '').trim();
const num = (v) => { const n = parseFloat(String(v ?? '').replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : null; };
const slugify = (s) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function companyByName(name) {
  const n = norm(name);
  if (!n) return null;
  const found = await Company.findOne({ name: new RegExp(`^${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
  if (found) return found;
  if (!APPLY) return { _id: new mongoose.Types.ObjectId(), name: n, __virtual: true };
  return Company.create({ name: n, slug: slugify(n) });
}

function mapWork(list = []) {
  return list
    .map((w) => ({
      company: norm(w.company ?? w.companyName),
      position: norm(w.position),
      description: norm(w.description ?? w.desc ?? w.roleDescription)
    }))
    .filter((w) => w.company || w.position);
}

/** Splits legacy generic socialLinks into the dedicated fields where it can. */
function mapSocial(student, legacyProfile) {
  const out = {
    linkedinLink: norm(legacyProfile?.linkedinLink), githubLink: norm(legacyProfile?.githubLink),
    codingProfileLink: norm(legacyProfile?.codingProfileLink),
    additionalSocial: (legacyProfile?.additionalSocial || []).map((s) => ({ platform: norm(s.platform), url: norm(s.url) }))
  };
  for (const s of student.socialLinks || []) {
    const platform = norm(s.platform), url = norm(s.url);
    if (!url) continue;
    if (/linkedin/i.test(platform + url) && !out.linkedinLink) out.linkedinLink = url;
    else if (/github/i.test(platform + url) && !out.githubLink) out.githubLink = url;
    else if (!out.additionalSocial.some((x) => x.url === url)) out.additionalSocial.push({ platform, url });
  }
  return out;
}

/** Moves an inline base64 PDF out of Mongo onto disk; returns resume metadata or null. */
function convertResume(userId, legacyProfile, studentEmail) {
  const raw = legacyProfile?.resumeUrl || '';
  if (!raw) return null;
  const m = raw.match(/^data:application\/pdf;base64,(.+)$/s);
  if (!m) {
    stats.resumesSkipped.push(`${studentEmail}: resume is a remote reference (${raw.slice(0, 60)}…), not importable`);
    return null;
  }
  const buf = Buffer.from(m[1], 'base64');
  if (!buf.slice(0, 4).equals(Buffer.from('%PDF'))) {
    stats.resumesSkipped.push(`${studentEmail}: legacy resume data is not a valid PDF`);
    return null;
  }
  const storagePath = path.join(RESUME_UPLOAD_DIR, `${userId}.pdf`);
  if (APPLY) { ensureUploadDirs(); fs.writeFileSync(storagePath, buf); }
  stats.resumesConverted++;
  return {
    fileName: norm(legacyProfile.resumeFileName) || 'resume.pdf', mimeType: 'application/pdf',
    sizeBytes: buf.length, storagePath, uploadedAt: new Date()
  };
}

async function migrateStudents(legacy) {
  const students = await legacy.collection('students').find().toArray();
  const profiles = await legacy.collection('profiles').find().toArray();
  const profileByEmail = new Map(profiles.map((p) => [norm(p.email).toLowerCase(), p]));
  stats.students = students.length;

  for (const s of students) {
    const email = norm(s.email).toLowerCase();
    if (!email) { stats.warnings.push('student with no email skipped'); continue; }
    const lp = profileByEmail.get(email);
    const pd = s.personalDetails || {};
    const firstName = norm(lp?.firstName || pd.firstName), lastName = norm(lp?.lastName || pd.lastName);

    let user = await User.findOne({ email });
    if (user) {
      stats.usersExisting++;
    } else {
      const passwordHash = looksHashed(s.password)
        ? s.password
        : await bcrypt.hash(norm(s.password) || Math.random().toString(36), 10);
      const doc = {
        name: [firstName, lastName].filter(Boolean).join(' ') || email.split('@')[0],
        email, passwordHash, role: 'student',
        rollNumber: norm(pd.enrollmentNumber || lp?.enrollmentNumber) || undefined,
        batchYear: num(s.qualifications?.passingYear ?? lp?.collegePassingYear) || undefined,
        cgpa: num(s.qualifications?.cgpa ?? lp?.collegeCgpa) ?? undefined
      };
      user = APPLY ? await User.create(doc) : { _id: new mongoose.Types.ObjectId(), ...doc };
      stats.usersCreated++;
    }

    const resume = convertResume(user._id, lp, email);
    const social = mapSocial(s, lp);
    const profileDoc = {
      firstName, lastName, phone: norm(lp?.phone || s.phone),
      collegeName: norm(lp?.collegeName || s.qualifications?.collegeName), universityName: norm(lp?.universityName),
      twelfthPercentage: norm(lp?.twelfthPercentage), twelfthPassingYear: norm(lp?.twelfthPassingYear), twelfthSchoolName: norm(lp?.twelfthSchoolName),
      tenthPercentage: norm(lp?.tenthPercentage), tenthPassingYear: norm(lp?.tenthPassingYear), tenthSchoolName: norm(lp?.tenthSchoolName),
      ...social,
      workExperience: mapWork(lp?.workExperience?.length ? lp.workExperience : s.workExperience),
      additionalEducation: (lp?.additionalEducation || []).map((e) => ({ degree: norm(e.degree), score: norm(e.score), year: norm(e.year) })),
      ...(resume ? { resume } : {})
    };
    if (APPLY) {
      // $set only the fields we have, so re-running never blanks data a student has since edited
      // in the unified app. Empty legacy values are dropped for the same reason.
      const set = Object.fromEntries(Object.entries(profileDoc).filter(([, v]) => !(v === '' || (Array.isArray(v) && v.length === 0))));
      await Profile.findOneAndUpdate({ userId: user._id }, { $setOnInsert: { userId: user._id, ...set } }, { upsert: true });
    }
    stats.profilesWritten++;

    for (const a of s.appliedJobs || []) {
      const company = await companyByName(a.companyName);
      if (!company) continue;
      if (APPLY) {
        await Application.updateOne(
          { studentId: user._id, companyId: company._id },
          { $setOnInsert: { studentId: user._id, companyId: company._id, status: 'APPLIED', appliedAt: a.appliedAt || new Date() } },
          { upsert: true }
        );
      }
      stats.applications++;
    }
  }
}

async function migrateJobs(legacy) {
  const jobs = await legacy.collection('jobs').find().toArray();
  stats.jobs = jobs.length;
  for (const j of jobs) {
    const company = await companyByName(j.companyName);
    if (!company) { stats.warnings.push('job with no company skipped'); continue; }
    const existing = await PlacementDrive.findOne({ companyId: company._id, applyUrl: norm(j.googleFormUrl), lastDateToApply: j.lastDateToApply });
    if (existing) { stats.drivesExisting++; continue; }

    const closed = j.status === 'Closed' || new Date(j.lastDateToApply) < new Date();
    if (APPLY) {
      const drive = await PlacementDrive.create({
        companyId: company._id, status: closed ? 'Closed' : 'Active',
        lastDateToApply: j.lastDateToApply, examDate: j.examDate || null,
        location: norm(j.location), salary: norm(j.salary), bondDetails: norm(j.bondDetails) || 'None',
        description: norm(j.descriptionText), applyUrl: norm(j.googleFormUrl)
      });
      // Closed/past drives stay listed for reference but don't generate fresh calendar events.
      if (!closed) {
        const { onEventCreated } = await import('../services/audienceSyncService.js');
        const defs = [{ title: `${company.name} — Application closes`, eventType: 'APPLICATION_DEADLINE', startDateTime: j.lastDateToApply }];
        if (j.examDate && new Date(j.examDate) > new Date()) defs.push({ title: `${company.name} — Exam / Online Assessment`, eventType: 'EXAM', startDateTime: j.examDate });
        for (const def of defs) {
          const ev = await PlacementEvent.create({
            companyId: company._id, driveId: drive._id, location: norm(j.location), description: norm(j.descriptionText),
            audience: { mode: 'ALL', requiredStatuses: [] }, ...def
          });
          await onEventCreated(ev);
          drive.generatedEventIds.push(ev._id);
          stats.eventsCreated++;
        }
        await drive.save();
      }
    }
    stats.drivesCreated++;
  }
}

async function run() {
  console.log(`\n${APPLY ? 'APPLYING' : 'DRY RUN (nothing will be written — add --apply to import)'}`);
  console.log(`legacy source : ${LEGACY_URI}`);
  console.log(`target        : ${process.env.MONGO_URI}\n`);

  await connectDB(process.env.MONGO_URI);
  const legacyConn = await mongoose.createConnection(LEGACY_URI, { serverSelectionTimeoutMS: 8000 }).asPromise();
  const legacy = legacyConn.db;

  await migrateStudents(legacy);
  await migrateJobs(legacy);

  console.log('Result');
  console.log(`  legacy students           ${stats.students}`);
  console.log(`  users created             ${stats.usersCreated}   (already existing: ${stats.usersExisting})`);
  console.log(`  profiles written          ${stats.profilesWritten}`);
  console.log(`  resumes moved to disk     ${stats.resumesConverted}`);
  console.log(`  applications carried over ${stats.applications}`);
  console.log(`  legacy jobs               ${stats.jobs}`);
  console.log(`  drives created            ${stats.drivesCreated}   (already existing: ${stats.drivesExisting})`);
  console.log(`  calendar events created   ${stats.eventsCreated}`);
  if (stats.resumesSkipped.length) { console.log('\nResumes NOT migrated:'); stats.resumesSkipped.forEach((r) => console.log('  - ' + r)); }
  if (stats.warnings.length) { console.log('\nWarnings:'); stats.warnings.forEach((w) => console.log('  - ' + w)); }
  if (stats.usersCreated && APPLY) console.log('\nLegacy passwords were hashed on import. Consider asking migrated students to reset them.');
  console.log();

  await legacyConn.close();
  await mongoose.connection.close();
}

run().catch(async (e) => { console.error('Migration failed:', e.message); await mongoose.connection.close(); process.exit(1); });
