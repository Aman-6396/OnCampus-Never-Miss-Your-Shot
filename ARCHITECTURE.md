# OnCampus — Architecture & Contracts

Scope of this repository slice: **User Portal → Smart Placement Calendar + Notifications**, and **Company Knowledge & Question Bank**.
Not in scope: MCQ tests, score history, dashboard, profile, JD/Apply, Admin Portal. Contracts for those are defined here so the other four branches can plug in without refactoring.

---

## 1. Eligibility model (the core design decision)

The frontend never computes eligibility. It calls `GET /api/calendar/events` and renders whatever comes back.

Two mechanisms resolve who sees an event, and an event may use either or both:

| Mechanism | Field on `PlacementEvent` | Use when |
|---|---|---|
| Explicit roster | `eligibleStudents: [ObjectId]` | Admin uploads a shortlist (e.g. the 500 who cleared screening) |
| Status rule | `audience.requiredStatuses: [String]` | Event applies to everyone at a given stage of that company's funnel |

Resolution at query time, in `calendarController.buildEligibilityFilter`:

```
visible(event, student) =
     event.audience.mode === 'ALL'
  OR student._id ∈ event.eligibleStudents
  OR application(student, event.companyId).status ∈ event.audience.requiredStatuses
```

`Application` is the join between a student and a company drive. It is **owned by the Apply module and written by the Admin portal**; this module only reads it. Status enum:

```
APPLIED → SHORTLISTED → ASSESSMENT_SELECTED → INTERVIEW_SELECTED → FINAL_SELECTED
                                                                 ↘ REJECTED (terminal, any stage)
```

Funnel walkthrough from the brief:

1. 1000 apply → `Application.status = APPLIED`. Deadline event uses `requiredStatuses: ['APPLIED']`.
2. Admin screens resumes → 500 move to `ASSESSMENT_SELECTED`. The OA event carries `requiredStatuses: ['ASSESSMENT_SELECTED']`, so the other 500 never see the event **or its reminders** — reminders are generated from the same resolved audience, not from a separate list.
3. 100 clear the OA → `INTERVIEW_SELECTED`. Technical and HR interview events become visible to exactly those 100.
4. 20 are selected → `FINAL_SELECTED`. The final-selection notification fans out to those 20.

A `REJECTED` student never matches a forward status, so visibility collapses automatically. No cron job has to "revoke" anything.

**Reminder consistency rule:** notifications are materialised by `reminderService` using `resolveAudience(event)` — the exact same function the calendar query uses. If an admin changes a roster after reminders are scheduled, `reconcileEvent(eventId)` deletes pending notifications for students who dropped out and creates them for students who were added. Sent notifications are never retracted.

---

## 2. Database schema

Collections owned by this module: `PlacementEvent`, `Notification`, `Company`, `PlacementHistory`, `RecruitmentRound`, `Question`.
Collections read but not owned: `User`, `Application`.

```js
User {                         // shared — Profile module owns writes
  _id, name, email, passwordHash, role: 'student'|'admin',
  rollNumber, branch, batchYear, cgpa,
  google: { refreshToken, calendarId, connectedAt }   // written by this module only
}

Application {                  // shared — Apply module + Admin own writes
  _id, studentId, companyId, driveId, jdId,
  status: APPLIED|SHORTLISTED|ASSESSMENT_SELECTED|INTERVIEW_SELECTED|FINAL_SELECTED|REJECTED,
  statusHistory: [{ status, changedAt, changedBy, note }],
  appliedAt
}

Company           { _id, name, slug, logo, description, website, industry, headquarters, tags }
PlacementHistory  { _id, companyId, year, studentsSelected, studentsAppeared, roles, ctc, rounds: [String], dataAvailable }
RecruitmentRound  { _id, companyId, year, roundNumber, roundName, roundType, description, durationMinutes }
Question          { _id, companyId, year, category, round, question, difficulty, source, verified, topics }

PlacementEvent {
  _id, companyId, title,
  eventType: APPLICATION_DEADLINE|ONLINE_ASSESSMENT|EXAM|DRIVE|TECHNICAL_INTERVIEW|HR_INTERVIEW|RESULT|FINAL_SELECTION,
  startDateTime, endDateTime, description, location, venueType,
  round: { number, name },
  applicationId, driveId, createdBy,
  eligibleStudents: [ObjectId],
  audience: { mode: 'ALL'|'ROSTER'|'STATUS', requiredStatuses: [String] },
  reminderSettings: { enabled, offsets: [1440, 120] },   // minutes before start
  googleCalendarEnabled, status: SCHEDULED|RESCHEDULED|COMPLETED|CANCELLED
}

Notification {
  _id, studentId, companyId, eventId,
  type: APPLICATION_DEADLINE|ASSESSMENT_REMINDER|EXAM_REMINDER|INTERVIEW_SHORTLISTED
      |INTERVIEW_REMINDER|RESULT|FINAL_SELECTION|GENERAL,
  title, message, scheduledAt, sentAt,
  isRead,                                          // read state — independent of delivery
  status: PENDING|SENT|FAILED|CANCELLED,           // delivery state
  channels: { inApp: ..., push: ... },             // per-channel outcome
  meta: { offsetMinutes }
}
```

Indexes that matter: `PlacementEvent { startDateTime, companyId }`, `PlacementEvent { eligibleStudents }`, `Application { studentId, companyId }` unique, `Notification { studentId, status, scheduledAt }`, `Question { companyId, year, category }`, text index on `Question.question`.

---

## 3. API contracts

All routes under `/api`. All student routes require `Authorization: Bearer <jwt>`.

Envelope: `{ success: true, data, meta? }` or `{ success: false, error: { code, message, details? } }`.

### Calendar
```
GET  /api/calendar/events?from=ISO&to=ISO&type=&company=&status=
     → data: [EventSummary]   // eligibility-filtered server-side, always
GET  /api/calendar/events/:id
     → data: EventDetail      // 404 if the caller is not in the resolved audience
```

### Notifications
```
GET   /api/notifications?status=&unreadOnly=true&page=&limit=
      → data: [Notification], meta: { total, unreadCount, page, limit }
PATCH /api/notifications/:id/read
PATCH /api/notifications/read-all
```

### Companies
```
GET /api/companies?search=&industry=&page=&limit=
GET /api/companies/:id
GET /api/companies/:id/history            → last 5 years, descending
GET /api/companies/:id/rounds?year=       → grouped by year when year omitted
GET /api/companies/:id/questions?year=&category=&round=&difficulty=&search=
```

### Questions
```
GET /api/questions?company=&category=&year=&round=&difficulty=&search=&page=&limit=
    → meta.facets = { years[], categories[], rounds[], difficulties[] }
```

### Google Calendar
```
GET    /api/google/status                 → { connected, connectedAt, email }
GET    /api/google/auth-url               → { url }          // OAuth consent, state = signed jwt
GET    /api/google/callback?code=&state=  → redirects to client with ?google=connected
POST   /api/google/events/:eventId        → pushes one event, returns { googleEventId, htmlLink }
POST   /api/google/sync                   → pushes all upcoming eligible events
DELETE /api/google/disconnect
```

MongoDB stays the source of truth. Google holds a projection; `googleEventId` is stored on a `CalendarSync` doc, and re-syncing an event patches the existing Google event rather than duplicating it.

### Consumed from other branches (do not implement here)
```
GET /api/jd/:jdId                  // JD/Apply module — "View JD" button target
POST /api/admin/events             // Admin — creating a drive event calls
                                   //   reminderService.scheduleForEvent(event)
PATCH /api/admin/applications/:id/status
                                   // Admin — on status change calls
                                   //   reminderService.reconcileCompany(companyId)
                                   //   notificationService.notifyStatusChange(application)
```
Both hooks are exported from `services/` so admin controllers can import them directly — no HTTP round trip between our own modules.

---

## 4. Authentication flow

1. `POST /api/auth/login` → verify bcrypt hash → sign JWT `{ sub, role, batchYear }`, 7-day expiry.
2. Client stores the token in memory + `localStorage`, attaches it via an Axios request interceptor.
3. `middleware/auth.js` verifies, loads the user, attaches `req.user`. `requireRole('admin')` guards admin routes.
4. A 401 from any call triggers the Axios response interceptor → clear token → redirect to `/login`.
5. Google OAuth is **separate from app auth**. The app JWT is passed as the OAuth `state` parameter so the callback can attribute the refresh token to the right student without a session cookie. Only the refresh token is persisted; access tokens are fetched on demand.

---

## 5. Component conventions

- One folder per page under `pages/`, colocated `.jsx` + `.css`.
- Shared primitives in `components/`, each with a named export and a `.css` file scoped by a `oc-` class prefix.
- Colour, spacing, radius and shadow only via CSS custom properties from `styles/tokens.css`. No raw hex in component files.
- Data access only through `services/*Api.js`. No component calls Axios directly.
- Loading, empty and error states are required for every data view — `<StateBlock kind="loading|empty|error" />`.

## 6. Folder structure

See the repo tree in `README.md`.

## 7. Git workflow

One repository, trunk-based with short-lived feature branches:

```
main            protected, always deployable
  develop       integration branch, CI runs here
    feature/user-calendar
    feature/user-question-bank
    feature/user-profile-jd
    feature/admin-company
    feature/admin-students
```

- Branch from `develop`, rebase onto `develop` before opening a PR.
- PR requires one review from an owner of a touched module.
- **Shared files** (`models/`, `middleware/auth.js`, `styles/tokens.css`, `components/`) change only via a PR that tags every module owner. Model changes are announced before merge — this is what prevents the "four isolated apps merged at the end" failure.
- Commits: `feat(calendar): ...`, `fix(questions): ...`, `chore(db): ...`.
- Merge `develop → main` behind a tag at each demo milestone.

---

## 8. The audience sync orchestrator (single centralized integration point)

Everything above resolves *whether* a student is eligible for an event. This section is about making sure that decision reaches every delivery channel — Calendar, in-app Notifications, Browser Push, and Google Calendar — at the same time, so they never drift out of sync with each other.

`services/audienceSyncService.js` is the one file the Admin portal should import. It does not make its own eligibility decisions; it fans an event out to `reminderService` (in-app + push notifications) and `googleCalendarSyncService` (Google) in parallel:

```js
import { onEventCreated, onEventUpdated, onEligibilityChanged, onEventCancelled }
  from '../services/audienceSyncService.js';

await onEventCreated(event);        // new PlacementEvent
await onEventUpdated(event);        // date/time/location/description changed
await onEligibilityChanged(event);  // roster or Application.status changed
await onEventCancelled(event);      // drive called off
```

Each call is idempotent — re-running any of them (e.g. because a PDF import retried) never creates duplicate reminders or duplicate Google events, because both `reminderService` and `googleCalendarSyncService` key their writes off `(studentId, eventId, ...)` uniqueness rather than blindly appending.

### Google Calendar sync layer

`services/googleCalendarSyncService.js` sits on top of the existing `googleCalendarService.js` (OAuth client, low-level insert/patch/delete against the Google API) and adds the eligibility-aware orchestration:

| Function | When it runs |
|---|---|
| `syncEventForStudent(studentId, event)` | Push/patch one event for one student, after checking both "connected" and "eligible" |
| `syncEligibleAudience(event)` | Push/patch an event to every currently-eligible, connected student — call after create or update |
| `reconcileEventSync(event)` | Diff synced students against currently-eligible students; remove Google events for dropouts, add for newcomers |
| `cancelEventSync(event)` | Remove the synced copy from every student who had it |
| `syncStudentUpcomingEvents(studentId)` | Manual "Sync Now" and the automatic backfill run once on OAuth connect |

`pushEvent` in the base service always inserts-or-patches keyed on the `CalendarSync` unique index (`studentId + eventId`), so calling `syncEligibleAudience` again after an event's time changes updates the existing Google event in place — never a duplicate.

### Push notification layer

`services/pushNotificationService.js` wraps `web-push` with VAPID. It is invoked from two places, not left as an unused model:

1. `reminderService.dispatchDue()` — the cron tick that flips PENDING reminders to SENT also sends push to every subscribed device, respecting `User.notificationPreferences.push`.
2. `notificationService.notifyStatusChange` / `notifyEventAudience` — immediate notifications (shortlisted, offer, result) push right away rather than waiting for the next cron tick.

A 404/410 response from a push endpoint (the browser unsubscribed without telling us) triggers immediate cleanup of that `PushSubscription` row rather than retrying it forever.

### PDF eligibility contract

`services/pdfEligibilityService.js` is a genuine implementation (using `pdf-parse`), not just a documented contract — the Admin team can call it directly or replace it, as long as the final write goes through `audienceSyncService.onEligibilityChanged` (or the bulk `onCompanyEligibilityChanged`) so the eligibility decision propagates everywhere in one call:

```
extractText(buffer)          → raw PDF text
parseStudentRows(text)       → [{ email, roll, nameGuess, raw }]
matchStudents(rows)          → { matched: [...], unmatched: [...] }   -- read-only, nothing written
confirmEligibility(eventId, studentIds)
                              → writes PlacementEvent.eligibleStudents
                                then calls onEligibilityChanged(event)
```

Matching precedence is college email, then roll number — name is carried for the admin's review screen but is never sufficient alone to resolve an identity, per the brief.

A minimal, explicitly **provisional** controller/route (`controllers/eligibilityImportController.js`, mounted at `/api/admin/eligibility/*`, admin-role gated) exposes this as a working HTTP contract on day one. The Admin developers own the actual upload UI and review UX and are expected to replace this controller — the service functions underneath are the reusable part.

### Notification delivery model

`Notification.status` (PENDING/SENT/FAILED/CANCELLED) tracks *delivery*; `Notification.isRead` tracks whether the student has seen it — the two never conflate. `Notification.channels.{inApp,push}` records per-channel outcome, so a push failure (e.g. an expired subscription) never hides an in-app notification that already succeeded.

### Question verification model

`Question.verificationStatus` (PENDING/APPROVED/REJECTED) defaults to `APPROVED`, so existing seed/verified data needs no migration. `POST /api/companies/:id/questions` always forces new submissions to `PENDING` server-side — `submittedBy`, `submittedAt`, `verified`, and `verificationStatus` are never accepted from the request body, regardless of what the client sends. A student can see their own PENDING submissions (so they know it went through) but never anyone else's PENDING or REJECTED content.

---

## 9. Unified student portal (merge of the profile / drives project)

### New collections

```js
Profile {                       // one per student; created lazily on first save
  userId → User (unique),
  firstName, lastName, phone,
  collegeName, universityName,
  twelfthPercentage/PassingYear/SchoolName, tenthPercentage/PassingYear/SchoolName,
  linkedinLink, githubLink, codingProfileLink, additionalSocial: [{ platform, url }],
  workExperience: [{ company, position, description }],
  additionalEducation: [{ degree, score, year }],
  resume: { fileName, mimeType, sizeBytes, storagePath /* select:false */, uploadedAt }
}

PlacementDrive {                // an open-to-everyone listing; applying happens on applyUrl
  companyId → Company, status: Active|Closed,
  lastDateToApply, examDate?, location, salary, bondDetails, description, applyUrl,
  generatedEventIds: [PlacementEvent]     // events this drive created
}
```

**No duplicated facts.** `Profile` deliberately omits what `User` already holds. The API presents one merged document:

| Profile page field | Stored in |
|---|---|
| Enrollment number | `User.rollNumber` |
| College CGPA | `User.cgpa` |
| College passing year | `User.batchYear` |
| Branch | `User.branch` |
| Name / email | `User.name` / `User.email` (email is read-only: it is the login identity) |
| everything else above | `Profile` |

`PUT /api/profile/me` splits the body across the two collections and ignores `email`, `role`, `_id`, `userId` and any other field it does not recognise.

**A drive is not an Application and not a calendar event.** It is a posting. Creating one generates `PlacementEvent` rows (`APPLICATION_DEADLINE`, optional `EXAM`) with `audience.mode = 'ALL'` and `driveId` set, then calls `onEventCreated`. Reminders, push and Google sync follow with no drive-specific code. Closing a drive cancels its events through `onEventCancelled`.

### API added

| Route | Notes |
|---|---|
| `POST /api/auth/register` | student accounts only; role is never read from the body |
| `GET /api/profile/me`, `PUT /api/profile/me` | identity from the JWT only |
| `POST /api/profile/me/resume` (multipart `resume`), `GET /api/profile/me/resume` | owner-only; PDF ≤ 8 MB; streams the file |
| `GET /api/placement-drives[?status=]`, `GET /api/placement-drives/:id` | any signed-in student |
| `POST /api/placement-drives`, `PATCH /api/placement-drives/:id` | **provisional**, admin role |
| `POST /api/google/disconnect` | alias of `DELETE /api/google/disconnect` |

Success envelope is unchanged (`{ success, data, meta? }`); the client's Axios interceptor unwraps `data` and exposes `meta` as a non-enumerable property.

### Audience resolution — one definition

`resolveAudience(event)` (reminders, push, Google) and `buildEligibilityFilter` / `isEligible` (calendar) must agree. For `audience.mode = 'ALL'` that means **every student**, in both. (An earlier version resolved `ALL` through Applications for reminders while the calendar showed it to everyone; `verify` now fails if they diverge.)

### Reminder reconciliation

`reminderService.reconcileEvent(event)` brings stored reminders in line with the event *as it is now*:

1. **Dropped out** — a student no longer in the audience: their `PENDING` reminders become `CANCELLED`.
2. **Retimed** — `PENDING` reminders get `scheduledAt = startDateTime − offset` and refreshed text. (Without this a rescheduled event keeps firing relative to its old start, because the unique index rightly blocks re-insertion.)
3. **Re-armed** — an already-`SENT` reminder whose time no longer matches, and whose corrected time is still ahead, goes back to `PENDING` with a *"Rescheduled —"* message.
4. **Revived** — `CANCELLED` reminders of a student who regained eligibility return to `PENDING` (they cannot be re-inserted; the unique index still holds them).
5. **New** — students new to the audience get fresh rows.

Delivered notifications are never deleted.

### Google Calendar sync

`CalendarSync` is unique on `(studentId, eventId)`, so a connected student has at most one Google event per placement event. `googleCalendarSyncService` exposes `syncEligibleAudience`, `reconcileEventSync`, `cancelEventSync` and `syncStudentUpcomingEvents` (run automatically right after a student connects, and manually via *Sync Now*). The OAuth request uses `access_type=offline` and `prompt=select_account consent`, scopes `calendar.events` + `userinfo.email` only; the refresh token is stored server-side with `select: false`.

### Testing seams

`npm run admin` (`server/src/seed/simulate-admin.js`) performs admin-side actions (`move`, `cancel`, `status`, `list`) through the same service calls an Admin controller must make. `server/src/seed/google-sync-test.js` replaces Google's client with a recording fake to verify the sync logic without credentials.
