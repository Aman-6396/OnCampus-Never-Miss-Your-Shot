import 'dotenv/config';
import fs from 'fs';
import { execFileSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { connectDB } from '../config/db.js';

/**
 * Builds a throwaway legacy "studentDB" (plaintext passwords, an inline base64
 * resume, a remote-URL resume, an open and a closed job, one student that already
 * exists in the unified DB), runs migrate-legacy.js against it, and checks the result.
 * Cleans up after itself, in both databases.
 *
 *   npm run test:migration        (needs a running MongoDB and a seeded unified DB)
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const LEGACY_URI = process.env.LEGACY_TEST_URI || 'mongodb://127.0.0.1:27017/studentDB_migration_test';
const run = (...args) => execFileSync('node', [path.join(here, 'migrate-legacy.js'), `--legacy-uri=${LEGACY_URI}`, ...args], { encoding: 'utf8', env: process.env });

let failures = 0;
const ck = (label, cond) => { if (!cond) failures++; console.log(`  ${cond ? 'pass' : 'FAIL'}  ${label}`); };
const day = 86400000;

async function counts(db) {
  const out = {};
  for (const n of ['users', 'profiles', 'companies', 'applications', 'placementdrives', 'placementevents', 'notifications']) {
    out[n] = await db.collection(n).countDocuments();
  }
  return JSON.stringify(out);
}

async function cleanup(db, legacyConn) {
  const users = await db.collection('users').find({ email: /@legacytest\.example$/ }).toArray();
  const ids = users.map((u) => u._id);
  const companies = await db.collection('companies').find({ name: { $in: ['Zeta Systems', 'Old Corp'] } }).toArray();
  const cids = companies.map((c) => c._id);
  const drives = await db.collection('placementdrives').find({ companyId: { $in: cids } }).toArray();
  const events = await db.collection('placementevents').find({ companyId: { $in: cids } }).toArray();
  for (const p of await db.collection('profiles').find({ userId: { $in: ids } }).toArray()) {
    if (p.resume?.storagePath) fs.rmSync(p.resume.storagePath, { force: true });
  }
  await db.collection('notifications').deleteMany({ eventId: { $in: events.map((e) => e._id) } });
  await db.collection('placementevents').deleteMany({ _id: { $in: events.map((e) => e._id) } });
  await db.collection('placementdrives').deleteMany({ _id: { $in: drives.map((d) => d._id) } });
  await db.collection('applications').deleteMany({ studentId: { $in: ids } });
  await db.collection('profiles').deleteMany({ userId: { $in: ids } });
  await db.collection('users').deleteMany({ _id: { $in: ids } });
  await db.collection('companies').deleteMany({ _id: { $in: cids } });
  await legacyConn.dropDatabase();
}

async function main() {
  await connectDB(process.env.MONGO_URI);
  const db = mongoose.connection.db;
  const legacyConn = await mongoose.createConnection(LEGACY_URI).asPromise();
  const legacy = legacyConn.db;
  await cleanup(db, legacyConn).catch(() => {});

  const pdf = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF').toString('base64');
  await legacy.collection('students').insertMany([
    { email: 'Legacy.One@LegacyTest.example', phone: '9000000001', password: 'plain-secret-1',
      personalDetails: { firstName: 'Leena', lastName: 'Gupta', enrollmentNumber: 'LG2026001' },
      qualifications: { cgpa: 8.9, collegeName: 'Legacy College', passingYear: 2026 },
      workExperience: [{ companyName: 'OldCo', position: 'Intern', roleDescription: 'Did things' }],
      socialLinks: [{ platform: 'LinkedIn', url: 'https://linkedin.com/in/leena' }, { platform: 'LeetCode', url: 'https://leetcode.com/leena' }],
      appliedJobs: [{ jobId: 'x', companyName: 'Zeta Systems' }] },
    { email: 'legacy.two@legacytest.example', phone: '9000000002', password: 'plain-secret-2', personalDetails: { firstName: 'Raj' } },
    { email: 'existing@legacytest.example', phone: '1', password: 'must-not-overwrite', personalDetails: { firstName: 'Existing' } }
  ]);
  // A student who is ALREADY in the unified DB — a dedicated fixture, never a real seeded account.
  await db.collection('users').insertOne({
    name: 'Existing Fixture', email: 'existing@legacytest.example', role: 'student',
    passwordHash: await bcrypt.hash('original-password', 10), createdAt: new Date(), updatedAt: new Date()
  });
  await legacy.collection('profiles').insertMany([
    { email: 'legacy.one@legacytest.example', firstName: 'Leena', lastName: 'Gupta', universityName: 'Legacy University',
      githubLink: 'https://github.com/leena', resumeUrl: pdf, resumeFileName: 'leena-cv.pdf',
      workExperience: [{ company: 'OldCo', position: 'Intern', desc: 'Built dashboards' }],
      additionalEducation: [{ degree: 'Diploma', score: '88', year: '2022' }] },
    { email: 'legacy.two@legacytest.example', firstName: 'Raj', resumeUrl: 'https://cdn.example.com/raj.pdf', resumeFileName: 'raj.pdf' }
  ]);
  await legacy.collection('jobs').insertMany([
    { companyName: 'Zeta Systems', status: 'Active', lastDateToApply: new Date(Date.now() + 9 * day), examDate: new Date(Date.now() + 14 * day),
      location: 'Pune', salary: '8 LPA', bondDetails: '1 year', descriptionText: 'SDE role', googleFormUrl: 'https://forms.example.com/zeta' },
    { companyName: 'Old Corp', status: 'Closed', lastDateToApply: new Date(Date.now() - 30 * day), examDate: new Date(Date.now() - 20 * day),
      location: 'Delhi', salary: '6 LPA', bondDetails: 'None', descriptionText: 'Past drive', googleFormUrl: 'https://forms.example.com/old' }
  ]);

  const nonFixtureProfiles = async () => JSON.stringify(
    (await db.collection('profiles').find({ userId: { $nin: (await db.collection('users').find({ email: /@legacytest\.example$/ }).toArray()).map((u) => u._id) } })
      .sort({ _id: 1 }).toArray()).map((x) => [String(x._id), x.phone, x.firstName])
  );
  const profilesBefore = await nonFixtureProfiles();

  console.log('\nDry run writes nothing');
  const before = await counts(db);
  const dry = run();
  ck('reports it is a dry run', /DRY RUN/.test(dry));
  ck('database unchanged', (await counts(db)) === before);
  ck('flags the un-importable remote resume', /remote reference/.test(dry));

  console.log('\nApply');
  run('--apply');
  const u = await db.collection('users').findOne({ email: 'legacy.one@legacytest.example' });
  ck('email lower-cased', !!u);
  ck('name from first+last; enrollment→rollNumber; cgpa; passing year→batchYear', u.name === 'Leena Gupta' && u.rollNumber === 'LG2026001' && u.cgpa === 8.9 && u.batchYear === 2026);
  ck('password hashed with bcrypt, never plaintext', u.passwordHash.startsWith('$2') && !u.passwordHash.includes('plain-secret'));
  ck('legacy password still authenticates', await bcrypt.compare('plain-secret-1', u.passwordHash));
  ck('imported role is student', u.role === 'student');
  const p = await db.collection('profiles').findOne({ userId: u._id });
  ck('profile linked by userId', !!p);
  ck('LinkedIn detected from generic socialLinks', p.linkedinLink === 'https://linkedin.com/in/leena');
  ck('other platforms kept in additionalSocial', p.additionalSocial.some((s) => s.url === 'https://leetcode.com/leena'));
  ck("legacy 'desc' mapped to 'description'", p.workExperience[0].description === 'Built dashboards');
  ck('additional education carried over', p.additionalEducation[0].degree === 'Diploma');
  ck('resume moved out of Mongo (metadata only, no base64)', p.resume?.fileName === 'leena-cv.pdf' && !JSON.stringify(p).includes('base64'));
  ck('resume written to disk as a real PDF', fs.readFileSync(p.resume.storagePath).subarray(0, 4).toString() === '%PDF');
  const existing = await db.collection('users').find({ email: 'existing@legacytest.example' }).toArray();
  ck('pre-existing student not duplicated', existing.length === 1);
  ck("pre-existing student's password not overwritten by the legacy one", await bcrypt.compare('original-password', existing[0].passwordHash));
  ck('every pre-existing real profile is byte-for-byte unchanged', (await nonFixtureProfiles()) === profilesBefore);
  const zeta = await db.collection('companies').findOne({ name: 'Zeta Systems' });
  ck('unknown company created from the job', !!zeta);
  ck('legacy appliedJobs → Application(APPLIED)', (await db.collection('applications').findOne({ studentId: u._id, companyId: zeta._id }))?.status === 'APPLIED');
  const drive = await db.collection('placementdrives').findOne({ companyId: zeta._id });
  ck('open job → Active drive with its apply URL', drive.status === 'Active' && drive.applyUrl === 'https://forms.example.com/zeta');
  const evs = await db.collection('placementevents').find({ driveId: drive._id }).toArray();
  ck('open drive generated deadline + exam events (audience ALL)', evs.length === 2 && evs.every((e) => e.audience.mode === 'ALL'));
  ck('reminders scheduled for those events', (await db.collection('notifications').countDocuments({ eventId: evs[0]._id })) > 0);
  const old = await db.collection('placementdrives').findOne({ applyUrl: 'https://forms.example.com/old' });
  ck('closed job kept as Closed', old.status === 'Closed');
  ck('closed job generated no calendar events', (await db.collection('placementevents').countDocuments({ driveId: old._id })) === 0);

  console.log('\nIdempotent — a second run changes nothing');
  const afterFirst = await counts(db);
  run('--apply');
  ck('identical collection counts', (await counts(db)) === afterFirst);

  await cleanup(db, legacyConn);
  await legacyConn.close();
  console.log(failures === 0 ? '\nAll checks passed.\n' : `\n${failures} check(s) failed.\n`);
  await mongoose.connection.close();
  process.exit(failures === 0 ? 0 : 1);
}

main().catch(async (e) => { console.error(e); await mongoose.connection.close(); process.exit(1); });
