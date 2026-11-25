const DAY_MS = 24 * 60 * 60 * 1000;

/** Classify date-only placement drives consistently in cards and calendar chips. */
export function getDrivePhase(drive, now = new Date()) {
  const deadline = new Date(drive?.lastDateToApply);
  if (drive?.status === 'Closed' || Number.isNaN(deadline.getTime())) return 'closed';

  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const deadlineDay = Date.UTC(deadline.getFullYear(), deadline.getMonth(), deadline.getDate());
  const daysLeft = Math.floor((deadlineDay - today) / DAY_MS);
  if (daysLeft < 0) return 'closed';
  return daysLeft <= 7 ? 'ongoing' : 'upcoming';
}
