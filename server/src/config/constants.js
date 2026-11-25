export const APPLICATION_STATUS = [
  'APPLIED',
  'SHORTLISTED',
  'ASSESSMENT_SELECTED',
  'INTERVIEW_SELECTED',
  'FINAL_SELECTED',
  'REJECTED'
];

export const EVENT_TYPES = [
  'APPLICATION_DEADLINE',
  'ONLINE_ASSESSMENT',
  'EXAM',
  'DRIVE',
  'TECHNICAL_INTERVIEW',
  'HR_INTERVIEW',
  'RESULT',
  'FINAL_SELECTION'
];

export const NOTIFICATION_TYPES = [
  'APPLICATION_DEADLINE',
  'ASSESSMENT_REMINDER',
  'EXAM_REMINDER',
  'INTERVIEW_SHORTLISTED',
  'INTERVIEW_REMINDER',
  'RESULT',
  'FINAL_SELECTION',
  'GENERAL'
];

export const QUESTION_CATEGORIES = ['DSA', 'Aptitude', 'DBMS', 'OOP', 'CN', 'Interview', 'Other'];
export const QUESTION_ROUNDS = [
  'Online Assessment', 'Coding Round', 'Technical Assessment',
  'Technical Interview', 'HR Interview', 'Other'
];
export const DIFFICULTIES = ['Easy', 'Medium', 'Hard', 'Unknown'];
export const VERIFICATION_STATUS = ['PENDING', 'APPROVED', 'REJECTED'];

// Mulberry Kiss = high-stakes, Blue Reverie = informational. Consumed by the client.
export const EVENT_SEVERITY = {
  APPLICATION_DEADLINE: 'critical',
  ONLINE_ASSESSMENT: 'critical',
  EXAM: 'critical',
  TECHNICAL_INTERVIEW: 'critical',
  HR_INTERVIEW: 'critical',
  FINAL_SELECTION: 'critical',
  DRIVE: 'info',
  RESULT: 'info'
};

// Which notification type a reminder for a given event type should carry.
export const REMINDER_TYPE_BY_EVENT = {
  APPLICATION_DEADLINE: 'APPLICATION_DEADLINE',
  ONLINE_ASSESSMENT: 'ASSESSMENT_REMINDER',
  EXAM: 'EXAM_REMINDER',
  DRIVE: 'GENERAL',
  TECHNICAL_INTERVIEW: 'INTERVIEW_REMINDER',
  HR_INTERVIEW: 'INTERVIEW_REMINDER',
  RESULT: 'RESULT',
  FINAL_SELECTION: 'FINAL_SELECTION'
};

export const DEFAULT_REMINDER_OFFSETS = [1440, 120]; // 1 day before, 2 hours before
