export const EVENT_LABEL = {
  APPLICATION_DEADLINE: 'Application deadline',
  ONLINE_ASSESSMENT: 'Online assessment',
  EXAM: 'Exam',
  DRIVE: 'Campus drive',
  TECHNICAL_INTERVIEW: 'Technical interview',
  HR_INTERVIEW: 'HR interview',
  RESULT: 'Result',
  FINAL_SELECTION: 'Final selection'
};

export const NOTIFICATION_LABEL = {
  APPLICATION_DEADLINE: 'Deadline',
  ASSESSMENT_REMINDER: 'Assessment',
  EXAM_REMINDER: 'Exam',
  INTERVIEW_SHORTLISTED: 'Shortlisted',
  INTERVIEW_REMINDER: 'Interview',
  RESULT: 'Result',
  FINAL_SELECTION: 'Selection',
  GENERAL: 'Update'
};

export const STATUS_LABEL = {
  APPLIED: 'Applied',
  SHORTLISTED: 'Shortlisted',
  ASSESSMENT_SELECTED: 'Cleared screening',
  INTERVIEW_SELECTED: 'Interview round',
  FINAL_SELECTED: 'Selected',
  REJECTED: 'Not progressing'
};

export const formatTime = (d) =>
  new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });

export const formatDate = (d) =>
  new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

export const formatDateLong = (d) =>
  new Date(d).toLocaleDateString('en-IN', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  });

export const formatRange = (start, end) =>
  end ? `${formatTime(start)} \u2013 ${formatTime(end)}` : formatTime(start);

export function relativeTime(date) {
  const diff = new Date(date) - Date.now();
  const mins = Math.round(Math.abs(diff) / 60000);
  const [value, name] =
    mins < 60 ? [mins, 'minute'] :
    mins < 1440 ? [Math.round(mins / 60), 'hour'] :
    mins < 43200 ? [Math.round(mins / 1440), 'day'] :
    [Math.round(mins / 43200), 'month'];
  const plural = value === 1 ? name : `${name}s`;
  return diff >= 0 ? `in ${value} ${plural}` : `${value} ${plural} ago`;
}

export const reminderLabel = (offsetMinutes) =>
  offsetMinutes == null
    ? 'On announcement'
    : offsetMinutes >= 1440
    ? `${Math.round(offsetMinutes / 1440)} day before`
    : `${Math.round(offsetMinutes / 60)} hours before`;

/** null, undefined and '' all mean the placement cell never published it. */
export const orUnavailable = (v) =>
  v === null || v === undefined || v === '' ? 'Information not available.' : v;

/** Initials fallback when a company logo file is missing. */
export const initials = (name = '') =>
  name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
