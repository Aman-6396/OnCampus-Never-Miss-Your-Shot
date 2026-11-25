import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import User from '../models/User.js';
import Application from '../models/Application.js';
import Company from '../models/Company.js';
import PlacementHistory from '../models/PlacementHistory.js';
import RecruitmentRound from '../models/RecruitmentRound.js';
import Question from '../models/Question.js';
import PlacementEvent from '../models/PlacementEvent.js';
import Notification from '../models/Notification.js';
import CalendarSync from '../models/CalendarSync.js';
import Profile from '../models/Profile.js';
import PlacementDrive from '../models/PlacementDrive.js';
import { scheduleForEvent } from '../services/reminderService.js';
import { notifyStatusChange } from '../services/notificationService.js';

/**
 * Seed policy: no invented placement statistics.
 * Where a real figure is not known, studentsSelected stays null and
 * dataAvailable is false, which the API renders as "Information not available."
 * Replace this file's data with your college's verified records before demo.
 */

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const at = (daysFromNow, hh, mm = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  d.setHours(hh, mm, 0, 0);
  return d;
};

const COMPANIES = [
  {
    name: 'Infosys',
    industry: 'IT services and consulting',
    headquarters: 'Bengaluru, India',
    website: 'https://www.infosys.com',
    description:
      'A global technology services and consulting firm. On campus it typically recruits for engineering and systems-engineer roles through a standardised aptitude and technical process.',
    tags: ['Service based', 'Mass recruiter']
  },
  {
    name: 'RSM',
    industry: 'Audit, tax and consulting',
    headquarters: 'Information not available.',
    website: '',
    description:
      'A professional services network hiring for technology-enabled audit, tax and consulting delivery roles.',
    tags: ['Consulting']
  },
  {
    name: 'Consultadd',
    industry: 'IT staffing and training',
    headquarters: 'Information not available.',
    website: '',
    description:
      'Recruits graduates into a train-and-deploy model for client-facing software engineering roles.',
    tags: ['Training and deployment']
  },
  {
    name: 'Optimus',
    industry: 'Information technology',
    headquarters: 'Information not available.',
    website: '',
    description: 'Information not available.',
    tags: []
  },
  {
    name: 'Juspay',
    industry: 'Payments technology',
    headquarters: 'Bengaluru, India',
    website: 'https://juspay.in',
    description:
      'Builds payments infrastructure for merchants and banks. Its campus process leans heavily on problem solving and systems thinking rather than framework familiarity.',
    tags: ['Product based', 'High bar']
  },
  {
    name: 'JTG',
    industry: 'Information technology',
    headquarters: 'Information not available.',
    website: '',
    description: 'Information not available.',
    tags: []
  },
  {
    name: 'Aihusion',
    industry: 'Artificial intelligence',
    headquarters: 'Information not available.',
    website: '',
    description: 'Information not available.',
    tags: []
  }
];

// roundType must match the RecruitmentRound enum.
const PROCESS = {
  Infosys: {
    2025: [
      ['Aptitude and reasoning', 'Aptitude', 'Quantitative, logical and verbal sections, sectionally timed.'],
      ['Technical assessment', 'Technical Assessment', 'Programming problems plus fundamentals across DBMS, OS and networks.'],
      ['Technical interview', 'Technical Interview', 'Projects, core subjects and one or two coding discussions.'],
      ['HR interview', 'HR Interview', 'Relocation, role fit and background discussion.'],
      ['Final selection', 'Final Selection', 'Offer roll-out by the placement cell.']
    ],
    2023: [
      ['Online assessment', 'Assessment', 'Combined aptitude and programming paper.'],
      ['Technical interview', 'Technical Interview', 'Information not available.'],
      ['HR interview', 'HR Interview', 'Information not available.'],
      ['Final selection', 'Final Selection', 'Information not available.']
    ]
  },
  Juspay: {
    2025: [
      ['Coding round', 'Assessment', 'Timed problem set emphasising correctness and edge cases.'],
      ['Technical interview I', 'Technical Interview', 'Live problem solving and reasoning about the approach.'],
      ['Technical interview II', 'Technical Interview', 'Systems and design discussion.'],
      ['Culture and fit discussion', 'HR Interview', 'Motivation, ownership and working style.'],
      ['Final selection', 'Final Selection', 'Offer discussion.']
    ],
    2024: [
      ['Coding round', 'Assessment', 'Information not available.'],
      ['Technical interview', 'Technical Interview', 'Information not available.'],
      ['Final selection', 'Final Selection', 'Information not available.']
    ]
  },
  Consultadd: {
    2025: [
      ['Aptitude test', 'Aptitude', 'Quantitative and logical reasoning.'],
      ['Technical assessment', 'Technical Assessment', 'Programming and core fundamentals.'],
      ['Technical interview', 'Technical Interview', 'Information not available.'],
      ['HR interview', 'HR Interview', 'Information not available.'],
      ['Final selection', 'Final Selection', 'Information not available.']
    ]
  },
  RSM: {
    2024: [
      ['Online assessment', 'Assessment', 'Aptitude with a business-reasoning section.'],
      ['Group discussion', 'Group Discussion', 'Case-style discussion in small groups.'],
      ['Technical interview', 'Technical Interview', 'Information not available.'],
      ['HR interview', 'HR Interview', 'Information not available.'],
      ['Final selection', 'Final Selection', 'Information not available.']
    ]
  }
};

const QUESTIONS = {
  Infosys: [
    [2025, 'DSA', 'Technical assessment', 'Reverse the words of a sentence in place without using extra arrays.', 'Medium', ['strings', 'two pointers']],
    [2025, 'DSA', 'Technical assessment', 'Find the second largest element in an unsorted array in a single pass.', 'Easy', ['arrays']],
    [2025, 'Aptitude', 'Aptitude and reasoning', 'Two pipes fill a tank in 12 and 18 minutes respectively. How long together?', 'Easy', ['time and work']],
    [2025, 'Aptitude', 'Aptitude and reasoning', 'A series: 3, 7, 16, 35, 74, ? Identify the next term.', 'Medium', ['series']],
    [2025, 'DBMS', 'Technical interview', 'Explain normalisation up to BCNF with an example of a table that violates 3NF.', 'Medium', ['normalisation']],
    [2025, 'DBMS', 'Technical interview', 'Difference between a clustered and a non-clustered index, and when each helps.', 'Medium', ['indexing']],
    [2025, 'OOP', 'Technical interview', 'Why does Java not support multiple inheritance of classes, and how do interfaces work around it?', 'Easy', ['inheritance']],
    [2025, 'CN', 'Technical interview', 'Walk through what happens between typing a URL and the page rendering.', 'Medium', ['http', 'dns']],
    [2025, 'Interview', 'HR interview', 'Are you willing to relocate, and how have you handled an unfamiliar environment before?', null, ['behavioural']],
    [2023, 'DSA', 'Online assessment', 'Check whether a given string is a palindrome ignoring non-alphanumeric characters.', 'Easy', ['strings']],
    [2023, 'Aptitude', 'Online assessment', 'A train crosses a 200 m platform in 20 s and a pole in 12 s. Find its length.', 'Medium', ['speed distance time']],
    [2023, 'Interview', 'HR interview', 'Describe a project you built and the part of it you would redo today.', null, ['projects']]
  ],
  Juspay: [
    [2025, 'DSA', 'Coding round', 'Given a stream of transactions, design a structure returning the median in logarithmic time.', 'Hard', ['heaps', 'design']],
    [2025, 'DSA', 'Coding round', 'Detect a cycle in a directed graph and return one cycle if present.', 'Medium', ['graphs', 'dfs']],
    [2025, 'DSA', 'Technical interview I', 'Design a rate limiter allowing N requests per sliding window per user.', 'Hard', ['sliding window', 'design']],
    [2025, 'OOP', 'Technical interview II', 'Model a payment retry pipeline. Which behaviours belong to the interface and which to implementations?', 'Medium', ['design']],
    [2025, 'CN', 'Technical interview II', 'Why would a payment callback be received twice, and how do you make the handler idempotent?', 'Hard', ['idempotency', 'http']],
    [2025, 'Interview', 'Culture and fit discussion', 'Tell us about a bug you chased for longer than you expected. What did you learn?', null, ['behavioural']],
    [2024, 'DSA', 'Coding round', 'Merge k sorted lists and state the complexity of your approach.', 'Medium', ['heaps', 'linked list']],
    [2024, 'DBMS', 'Technical interview', 'How would you keep a ledger table consistent under concurrent writes?', 'Hard', ['transactions', 'isolation']]
  ],
  Consultadd: [
    [2025, 'Aptitude', 'Aptitude test', 'If the compound interest on a sum for two years is 1050 and simple interest is 1000, find the rate.', 'Medium', ['interest']],
    [2025, 'DSA', 'Technical assessment', 'Remove duplicates from a sorted linked list.', 'Easy', ['linked list']],
    [2025, 'OOP', 'Technical interview', 'Explain method overloading versus overriding with a compiled example.', 'Easy', ['polymorphism']],
    [2025, 'DBMS', 'Technical assessment', 'Write a query returning the second highest salary per department.', 'Medium', ['sql', 'window functions']],
    [2025, 'Interview', 'HR interview', 'How do you feel about a training bond and a long deployment cycle?', null, ['behavioural']]
  ],
  RSM: [
    [2024, 'Aptitude', 'Online assessment', 'Interpret a revenue table and compute year-on-year growth for the flagged segment.', 'Medium', ['data interpretation']],
    [2024, 'Other', 'Group discussion', 'Should automation in audit reduce entry-level hiring? Argue either side.', null, ['group discussion']],
    [2024, 'DBMS', 'Technical interview', 'What is a foreign key constraint and how does cascade delete behave?', 'Easy', ['constraints']],
    [2024, 'Interview', 'HR interview', 'Why consulting rather than a core engineering role?', null, ['behavioural']]
  ],
  Optimus: [
    [2024, 'DSA', 'Information not available.', 'Implement binary search and state where it breaks on rotated arrays.', 'Easy', ['searching']],
    [2024, 'Aptitude', 'Information not available.', 'Find the probability of drawing two aces from a standard deck without replacement.', 'Medium', ['probability']]
  ],
  JTG: [
    [2023, 'OOP', 'Information not available.', 'What is encapsulation and how does it differ from abstraction in practice?', 'Easy', ['fundamentals']],
    [2023, 'CN', 'Information not available.', 'Compare TCP and UDP and give one use case that genuinely needs UDP.', 'Easy', ['transport layer']]
  ],
  Aihusion: [
    [2025, 'Other', 'Information not available.', 'Explain overfitting and two ways you have actually reduced it in a project.', 'Medium', ['machine learning']],
    [2025, 'DSA', 'Information not available.', 'Given embeddings, find the k nearest neighbours efficiently for repeated queries.', 'Hard', ['search', 'ml']]
  ]
};

// Years each company is recorded as having visited. studentsSelected stays null
// unless the number is verified — see seed policy above.
const HISTORY = {
  Infosys: [2025, 2024, 2023, 2022, 2021],
  Juspay: [2025, 2024, 2023],
  Consultadd: [2025, 2024, 2023],
  RSM: [2024, 2023],
  Optimus: [2024],
  JTG: [2023, 2022],
  Aihusion: [2025]
};

async function run() {
  await connectDB(process.env.MONGO_URI);

  await Promise.all([
    User.deleteMany({}), Application.deleteMany({}), Company.deleteMany({}),
    PlacementHistory.deleteMany({}), RecruitmentRound.deleteMany({}), Question.deleteMany({}),
    PlacementEvent.deleteMany({}), Notification.deleteMany({}), CalendarSync.deleteMany({}),
    Profile.deleteMany({}), PlacementDrive.deleteMany({})
  ]);
  console.log('[seed] cleared');

  // ---- companies ---------------------------------------------------------
  const companies = await Company.insertMany(
    COMPANIES.map((c) => ({ ...c, slug: slug(c.name), logo: `/logos/${slug(c.name)}.svg` }))
  );
  const byName = Object.fromEntries(companies.map((c) => [c.name, c]));

  await PlacementHistory.insertMany(
    Object.entries(HISTORY).flatMap(([name, years]) =>
      years.map((year) => ({
        companyId: byName[name]._id,
        year,
        studentsSelected: null,
        studentsAppeared: null,
        dataAvailable: false,
        rounds: (PROCESS[name]?.[year] || []).map((r) => r[0]),
        notes: 'Selection count not published by the placement cell for this year.'
      }))
    )
  );

  await RecruitmentRound.insertMany(
    Object.entries(PROCESS).flatMap(([name, years]) =>
      Object.entries(years).flatMap(([year, rounds]) =>
        rounds.map(([roundName, roundType, description], i) => ({
          companyId: byName[name]._id,
          year: Number(year),
          roundNumber: i + 1,
          roundName,
          roundType,
          description,
          eliminationRound: roundType !== 'Final Selection'
        }))
      )
    )
  );

  await Question.insertMany(
    Object.entries(QUESTIONS).flatMap(([name, rows]) =>
      rows.map(([year, category, round, question, difficulty, topics]) => ({
        companyId: byName[name]._id,
        year, category, round, question,
        difficulty: difficulty || 'Unknown',
        topics,
        source: 'Student submission',
        verified: true
      }))
    )
  );
  console.log('[seed] companies, history, rounds, questions');

  // ---- students ----------------------------------------------------------
  const passwordHash = await User.hashPassword('oncampus123');
  const students = await User.insertMany([
    { name: 'Aarav Mehta',  email: 'aarav@college.edu',  passwordHash, rollNumber: 'CS21001', branch: 'CSE', batchYear: 2026, cgpa: 8.6 },
    { name: 'Diya Sharma',  email: 'diya@college.edu',   passwordHash, rollNumber: 'CS21002', branch: 'CSE', batchYear: 2026, cgpa: 9.1 },
    { name: 'Rohan Verma',  email: 'rohan@college.edu',  passwordHash, rollNumber: 'IT21003', branch: 'IT',  batchYear: 2026, cgpa: 7.4 },
    // Development/test account for exercising the real Google OAuth flow end-to-end
    // (see README "Testing Google Calendar"). A seeded row, not special-cased
    // anywhere in application code — the app has no idea this student is "special".
    { name: 'Aman Mishra', email: 'mishraaman6396@gmail.com', passwordHash, rollNumber: 'CS21099', branch: 'CSE', batchYear: 2026, cgpa: 8.2 },
    { name: 'Placement Cell', email: 'admin@college.edu', passwordHash, role: 'admin' }
  ]);
  const [aarav, diya, rohan, aman, admin] = students;

  // A filled-in Profile for Aman so /portal/profile has something to show
  // immediately — everyone else starts with an empty profile, same as any
  // real new student would.
  await Profile.create({
    userId: aman._id,
    firstName: 'Aman', lastName: 'Mishra', phone: '+91 90000 00000',
    collegeName: 'Example Institute of Technology', universityName: 'Example University',
    twelfthPercentage: '92%', twelfthPassingYear: '2022', twelfthSchoolName: 'Example Sr. Sec. School',
    tenthPercentage: '94%', tenthPassingYear: '2020', tenthSchoolName: 'Example Sr. Sec. School',
    linkedinLink: 'https://linkedin.com/in/example', githubLink: 'https://github.com/example',
    workExperience: [{ company: 'Example Startup', position: 'SDE Intern', description: 'Built internal tooling over a summer.' }],
    additionalEducation: []
  });

  /**
   * Funnel state. This is what makes the three logins show three different
   * calendars from identical event data:
   *
   *   Infosys — Aarav: INTERVIEW_SELECTED (sees everything through HR)
   *             Diya:  ASSESSMENT_SELECTED (sees the OA, not the interviews)
   *             Rohan: APPLIED (sees only the deadline)
   *   Juspay  — Diya:  FINAL_SELECTED, Aarav: REJECTED
   */
  await Application.insertMany([
    { studentId: aarav._id, companyId: byName.Infosys._id, status: 'INTERVIEW_SELECTED', statusHistory: [{ status: 'INTERVIEW_SELECTED', changedBy: admin._id, note: 'Seeded demo: placement cell advanced this applicant.' }] },
    { studentId: diya._id,  companyId: byName.Infosys._id, status: 'ASSESSMENT_SELECTED', statusHistory: [{ status: 'ASSESSMENT_SELECTED', changedBy: admin._id, note: 'Seeded demo: placement cell advanced this applicant.' }] },
    { studentId: rohan._id, companyId: byName.Infosys._id, status: 'APPLIED' },
    { studentId: diya._id,  companyId: byName.Juspay._id,  status: 'FINAL_SELECTED', statusHistory: [{ status: 'FINAL_SELECTED', changedBy: admin._id, note: 'Seeded demo: placement cell selected this applicant.' }] },
    { studentId: aarav._id, companyId: byName.Juspay._id,  status: 'REJECTED' },
    { studentId: aarav._id, companyId: byName.Consultadd._id, status: 'APPLIED' },
    { studentId: rohan._id, companyId: byName.Consultadd._id, status: 'APPLIED' },
    { studentId: rohan._id, companyId: byName.Optimus._id, status: 'SHORTLISTED', statusHistory: [{ status: 'SHORTLISTED', changedBy: admin._id, note: 'Seeded demo: placement cell shortlisted this applicant.' }] },
    { studentId: aman._id,  companyId: byName.Infosys._id, status: 'ASSESSMENT_SELECTED', statusHistory: [{ status: 'ASSESSMENT_SELECTED', changedBy: admin._id, note: 'Seeded demo: placement cell advanced this applicant.' }] }
  ]);

  const ALL_APPLIED = ['APPLIED', 'SHORTLISTED', 'ASSESSMENT_SELECTED', 'INTERVIEW_SELECTED', 'FINAL_SELECTED'];

  const events = await PlacementEvent.insertMany([
    {
      companyId: byName.Infosys._id,
      title: 'Application closes',
      eventType: 'APPLICATION_DEADLINE',
      startDateTime: at(2, 23, 59),
      description: 'Last window to submit your application and updated resume for the Infosys drive.',
      venueType: 'ONLINE',
      audience: { mode: 'STATUS', requiredStatuses: ALL_APPLIED }
    },
    {
      companyId: byName.Infosys._id,
      title: 'Online assessment',
      eventType: 'ONLINE_ASSESSMENT',
      startDateTime: at(5, 10), endDateTime: at(5, 13),
      description: 'Aptitude and programming sections, sectionally timed. Keep your ID card and a stable connection ready.',
      location: 'Remote proctored', venueType: 'ONLINE',
      round: { number: 2, name: 'Technical assessment' },
      audience: { mode: 'STATUS', requiredStatuses: ['ASSESSMENT_SELECTED', 'INTERVIEW_SELECTED', 'FINAL_SELECTED'] }
    },
    {
      companyId: byName.Infosys._id,
      title: 'Technical interview',
      eventType: 'TECHNICAL_INTERVIEW',
      startDateTime: at(9, 9, 30), endDateTime: at(9, 13),
      description: 'Bring two printed resumes. Expect questions on your projects and core subjects.',
      location: 'Placement block, Room 204', venueType: 'CAMPUS',
      round: { number: 3, name: 'Technical interview' },
      audience: { mode: 'STATUS', requiredStatuses: ['INTERVIEW_SELECTED', 'FINAL_SELECTED'] }
    },
    {
      companyId: byName.Infosys._id,
      title: 'HR interview',
      eventType: 'HR_INTERVIEW',
      startDateTime: at(10, 11), endDateTime: at(10, 13),
      description: 'Role fit, relocation and background discussion.',
      location: 'Placement block, Room 201', venueType: 'CAMPUS',
      round: { number: 4, name: 'HR interview' },
      audience: { mode: 'STATUS', requiredStatuses: ['INTERVIEW_SELECTED', 'FINAL_SELECTED'] }
    },
    {
      companyId: byName.Infosys._id,
      title: 'Results announced',
      eventType: 'RESULT',
      startDateTime: at(13, 17),
      description: 'Final list published on the placement portal.',
      venueType: 'ONLINE',
      audience: { mode: 'STATUS', requiredStatuses: ALL_APPLIED }
    },
    {
      companyId: byName.Juspay._id,
      title: 'Pre-placement talk',
      eventType: 'DRIVE',
      startDateTime: at(1, 15), endDateTime: at(1, 16, 30),
      description: 'Engineering team walks through the payments stack and the roles on offer.',
      location: 'Seminar hall A', venueType: 'CAMPUS',
      audience: { mode: 'STATUS', requiredStatuses: ALL_APPLIED }
    },
    {
      companyId: byName.Juspay._id,
      title: 'Offer formalities',
      eventType: 'FINAL_SELECTION',
      startDateTime: at(4, 12),
      description: 'Document verification and offer letter hand-over at the placement cell.',
      location: 'Placement cell', venueType: 'CAMPUS',
      audience: { mode: 'STATUS', requiredStatuses: ['FINAL_SELECTED'] }
    },
    {
      companyId: byName.Consultadd._id,
      title: 'Aptitude test',
      eventType: 'EXAM',
      startDateTime: at(7, 14), endDateTime: at(7, 15, 30),
      description: 'Quantitative and logical reasoning. Non-programmable calculators are not permitted.',
      location: 'Computer centre, Lab 3', venueType: 'CAMPUS',
      round: { number: 1, name: 'Aptitude test' },
      audience: { mode: 'STATUS', requiredStatuses: ALL_APPLIED }
    },
    {
      companyId: byName.Optimus._id,
      title: 'Campus drive',
      eventType: 'DRIVE',
      startDateTime: at(15, 9), endDateTime: at(15, 17),
      description: 'Full-day drive. Reporting time 8:30 am at the main auditorium.',
      location: 'Main auditorium', venueType: 'CAMPUS',
      audience: { mode: 'STATUS', requiredStatuses: ['SHORTLISTED', 'ASSESSMENT_SELECTED', 'INTERVIEW_SELECTED'] }
    },
    {
      companyId: byName.Aihusion._id,
      title: 'Registration closes',
      eventType: 'APPLICATION_DEADLINE',
      startDateTime: at(-3, 23, 59),
      description: 'This drive has closed. Kept on the calendar for reference.',
      status: 'COMPLETED', venueType: 'ONLINE',
      audience: { mode: 'ALL', requiredStatuses: [] }
    }
  ]);
  console.log(`[seed] ${events.length} placement events`);

  // One open drive, created the same way the provisional admin endpoint does:
  // a PlacementDrive plus PlacementEvents carrying its driveId, audience ALL.
  // Amazon is NOT one of the verified campus companies above, so this uses
  // the Optimus record — replace with a real drive from your placement cell.
  const drive = await PlacementDrive.create({
    companyId: byName.Optimus._id,
    status: 'Active',
    lastDateToApply: at(6, 23, 59),
    examDate: at(12, 10),
    location: 'Information not available.',
    salary: 'Information not available.',
    bondDetails: 'None',
    description: '',
    applyUrl: 'https://forms.example.com/optimus-drive'
  });
  const driveEvents = await PlacementEvent.insertMany([
    { companyId: byName.Optimus._id, driveId: drive._id, title: 'Optimus — Application closes',
      eventType: 'APPLICATION_DEADLINE', startDateTime: drive.lastDateToApply,
      description: drive.description, audience: { mode: 'ALL', requiredStatuses: [] } },
    { companyId: byName.Optimus._id, driveId: drive._id, title: 'Optimus — Exam / Online Assessment',
      eventType: 'EXAM', startDateTime: drive.examDate,
      description: drive.description, audience: { mode: 'ALL', requiredStatuses: [] } }
  ]);
  drive.generatedEventIds = driveEvents.map((e) => e._id);
  await drive.save();
  events.push(...driveEvents);

  // ---- reminders + status notifications ---------------------------------
  let reminders = 0;
  for (const e of events) reminders += (await scheduleForEvent(e)).inserted;

  await notifyStatusChange({ studentId: aarav._id, companyId: byName.Infosys._id, status: 'INTERVIEW_SELECTED' });
  await notifyStatusChange({ studentId: diya._id,  companyId: byName.Infosys._id, status: 'ASSESSMENT_SELECTED' });
  await notifyStatusChange({ studentId: diya._id,  companyId: byName.Juspay._id,  status: 'FINAL_SELECTED' });
  await notifyStatusChange({ studentId: rohan._id, companyId: byName.Optimus._id, status: 'SHORTLISTED' });
  await notifyStatusChange({ studentId: aman._id,  companyId: byName.Infosys._id, status: 'ASSESSMENT_SELECTED' });

  // Deliver anything already due so the notifications page is not empty on first run.
  await Notification.updateMany(
    { status: 'PENDING', scheduledAt: { $lte: new Date() } },
    { $set: { status: 'SENT', sentAt: new Date() } }
  );

  console.log(`[seed] ${reminders} reminders scheduled`);
  console.log('\nSign in with any of these (password: oncampus123)');
  console.log('  aarav@college.edu  — deep in the Infosys funnel, rejected at Juspay');
  console.log('  diya@college.edu   — Infosys assessment stage, Juspay offer');
  console.log('  rohan@college.edu  — applied only; sees far fewer events');
  console.log('  mishraaman6396@gmail.com — Aman Mishra, dev/test account for the Google OAuth flow');
  console.log('  admin@college.edu  — placement cell (admin role)');
  await mongoose.connection.close();
}

run().catch(async (err) => {
  console.error('[seed] failed', err);
  await mongoose.connection.close();
  process.exit(1);
});
