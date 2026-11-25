# OnCampus — Never Miss Your Shot

One student portal: **placement calendar, reminders and notifications, Google Calendar sync, company knowledge and question bank, placement drives, and student profile with resume** — one React app, one Express API, one MongoDB database, one login.

```
oncampus/
├── client/     React 18 + Vite + React Router + Axios
├── server/     Node + Express + Mongoose, JWT auth, node-cron scheduler
├── ARCHITECTURE.md   schemas, API contracts, sync orchestration, merge decisions
└── README.md
```

---

## 1. Run it locally

Requires Node 18+ and MongoDB 6+.

```bash
# --- MongoDB (pick one) ---
mongod --dbpath ./data                                       # a local binary
sudo systemctl start mongod                                  # Linux service
brew services start mongodb-community                        # macOS
docker run -d --name oncampus-mongo -p 27017:27017 mongo:7   # Docker

# --- backend ---
cd server
cp .env.example .env          # then set JWT_SECRET (see the comment in the file)
npm install
npm run seed                  # demo data — see "Seeded accounts" below
npm run dev                   # http://localhost:5001/api

# --- frontend (second terminal) ---
cd client
npm install
npm run dev                   # http://localhost:5173
```

The Vite dev server proxies `/api` to `http://localhost:5001`. Sign in at <http://localhost:5173/login>.

### Seeded accounts (development only)

`npm run seed` wipes and recreates the demo data. Password for all: **`oncampus123`**.

| Email | Role | What it demonstrates |
|---|---|---|
| `mishraaman6396@gmail.com` | student | Aman Mishra — dev/test account for Google OAuth; filled-in profile; cleared Infosys screening |
| `aarav@college.edu` | student | deep in the Infosys funnel, rejected at Juspay |
| `diya@college.edu` | student | Infosys assessment stage, holds the Juspay offer |
| `rohan@college.edu` | student | applied only — sees far fewer events |
| `admin@college.edu` | admin | placement cell (used by the provisional admin endpoints) |

Aman is **not special-cased anywhere in the code** — he is an ordinary seeded row. The Google account used for sync is whichever one the person chooses in Google's own account chooser.

> The login page only prints a hint about seeded accounts in development builds; production bundles contain no demo credentials.

---

## 2. Environment variables

`server/.env` (copy from `server/.env.example`; never commit it):

| Variable | Needed | Notes |
|---|---|---|
| `MONGO_URI` | yes | one database for everything, default `mongodb://127.0.0.1:27017/oncampus` |
| `JWT_SECRET` | yes | `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `PORT` | no | default `5001` |
| `CLIENT_URL` | no | default `http://localhost:5173` (CORS + OAuth return redirect) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | for Google sync | server-side only; never sent to the browser |
| `GOOGLE_REDIRECT_URI` | for Google sync | `http://localhost:5001/api/google/callback` — must match Google Cloud **exactly** |
| `REMINDER_CRON`, `ENABLE_SCHEDULER` | no | reminder delivery tick, default every 5 minutes |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | for browser push | `npx web-push generate-vapid-keys` |
| `REGISTRATION_EMAIL_DOMAINS` | no | e.g. `college.edu` to restrict self-registration; empty = open |
| `AUTH_RATE_LIMIT_MAX` | no | login/register attempts per IP per 15 min, default 30 |
| `RESUME_UPLOAD_DIR` | no | default `server/uploads/resumes` |

---

## 3. Google Calendar — Google Cloud Console setup

Everything except Google sync works without this. Without credentials the **Connect Google Calendar** button shows *"Google Calendar is not set up on this server yet"* instead of failing silently.

1. <https://console.cloud.google.com> → create (or select) a project.
2. **APIs & Services → Library →** search **Google Calendar API → Enable**.
3. **Google Auth Platform** (formerly *OAuth consent screen*) **→ Get started**. App name `OnCampus`, your support email, audience **External**, contact email.
4. **Data Access → Add or remove scopes**, add exactly these two and nothing else:
   - `https://www.googleapis.com/auth/calendar.events`
   - `https://www.googleapis.com/auth/userinfo.email`
5. **Audience → Test users → Add users** → add `mishraaman6396@gmail.com` and any other tester. While the app is in *Testing*, **only listed test users can authorise**.
6. **Clients → Create client → Web application**:
   - Authorised JavaScript origins: `http://localhost:5173`
   - Authorised redirect URIs: `http://localhost:5001/api/google/callback`
   - Copy the **Client ID** and **Client secret**.
7. Put them in `server/.env` (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`) and **restart the server**.

**Things that will bite you in production**
- Apps in *Testing* status get refresh tokens that **expire after 7 days** — students must reconnect weekly until the app is published.
- `calendar.events` is a *sensitive* scope. Publishing to production for more than 100 users requires Google's app verification.
- Add your real deployed callback URL (HTTPS) to *Authorised redirect URIs* and set `GOOGLE_REDIRECT_URI` to match.

### Manual Google Calendar test (you must run this one)

This is the part that could **not** be run during development — it needs a real Google account and credentials. See §7 for exactly what was and wasn't verified.

1. Start MongoDB, backend, frontend (§1). `npm run seed`.
2. Sign in as `mishraaman6396@gmail.com`. Open **/portal/calendar**.
3. Click **Connect Google Calendar**. Google's **account chooser** must appear (the app sends `prompt=select_account consent`). Choose the account; Google asks for Calendar permission; allow.
4. You return to `/portal/calendar?google=connected`; the card now says **Google Calendar connected** with the authorised email. The server stores the refresh token (never sent to the browser) and immediately back-fills every upcoming event Aman is eligible for.
5. Open <https://calendar.google.com>. Events titled `OnCampus: <Company> · <event>` appear at the right time in **Asia/Kolkata**, each with two popup reminders (**1 day** and **2 hours** before).
6. Simulate the admin actions (no Admin UI exists yet — this CLI calls the same service functions an admin controller must call):
   ```bash
   cd server
   npm run admin -- list Infosys
   npm run admin -- move '^Online assessment$' 25     # shift it 25h later
   ```
   → the **same** Google event moves; no second copy. Reminders in OnCampus are retimed too.
   ```bash
   npm run admin -- cancel '^Results announced$'                              # event disappears from Google
   npm run admin -- status mishraaman6396@gmail.com Infosys REJECTED          # loses eligibility → Google events removed
   npm run admin -- status mishraaman6396@gmail.com Infosys INTERVIEW_SELECTED   # regains → events return
   ```
7. **Disconnect**, then **Connect** again — no duplicates (`CalendarSync` is unique on `studentId + eventId`).

---

## 4. Browser push (optional)

```bash
cd server && npx web-push generate-vapid-keys     # put both keys in .env, restart
```
The **Enable Notifications** card on the calendar page only appears when the server has VAPID keys *and* the browser supports push. Push needs HTTPS or `localhost`. Delivery has **not** been tested end to end — see §7.

---

## 5. Automated tests

```bash
cd server
npm run seed          # fresh data
npm run dev           # the API must be running for the HTTP suite (other terminal)
npm test              # runs the four suites below
```

| Command | What it proves |
|---|---|
| `npm run verify` | the eligibility funnel: students at different stages see different events; reminders exist for exactly the events a student can see; open-to-all drives reach everyone |
| `npm run test:google` | OnCampus's Google sync logic against a *recording fake* of Google's client: insert once, patch on change (never duplicate), remove on ineligibility/cancel, skip students who aren't connected, correct timezone/reminders/title, unique index blocks duplicates |
| `npm run test:migration` | the legacy-data import: dry-run writes nothing, passwords re-hashed, base64 resume moved to disk, drives/events/applications created, a second run is a no-op |
| `npm run e2e` | over real HTTP: auth + registration + input hardening, **profile privacy** (a student cannot read, overwrite or download another's data), resumes, drives, question submission/visibility, empty states, the **1,000-student funnel (1000 → 500 → 100 → 20)**, PDF shortlist → eligibility → reconciliation, reminders retiming when an event moves |

Real-browser suite (Firefox + Selenium; sign-in, registration, refresh persistence, calendar, event modal, Google redirect URL, logo navigation, profile edit/persist, resume upload, drives, question submission, notifications read/unread, cross-student privacy through the UI, 390px mobile layout):

```bash
pip install selenium
# API on :5001 (seeded) and the Vite dev server on :5173 must be running
FIREFOX_BIN=/path/to/firefox GECKODRIVER=/path/to/geckodriver python3 client/e2e/browser_test.py
```

The suites assume the standard seed data and clean up what they create.

---

## 6. How the two projects were merged

The base was the React/MERN project (JWT, eligibility, notifications, Google sync). The other was a static-HTML app (`profile.html`, `jobs.html`, `calendar.html`, `questionbank.html`) with its own `Student` model, its own login and a separate `studentDB` database.

| Feature in the other project | What happened |
|---|---|
| Student model + login + OTP | **Discarded, not ported.** It used plaintext password comparison, a hard-coded JWT secret literal, a `123456` master-OTP bypass and email-as-identity. Identity is the base project's `User` + JWT only |
| Profile (personal, education, work, social, extra education, resume) | **Rebuilt in React** at `/portal/profile`, backed by a `Profile` collection keyed by `userId → User`. Fields that already live on `User` (`rollNumber`≙enrollment, `cgpa`, `batchYear`≙passing year) are **not duplicated** — the API merges both documents into one shape so a fact has exactly one home |
| `GET /profile/:email`, `GET /tnp/all-profiles` | **Removed.** Replaced by `GET/PUT /api/profile/me`, identity from the JWT only. No route takes an email or an id |
| Resume as base64 in MongoDB | **Replaced.** Stored on disk by `multer`, metadata only in Mongo, filesystem path never sent to the client, streamed only to its owner. PDF-only, 8 MB limit |
| Jobs (`Job.js`) | **Normalised, not copied.** New `PlacementDrive` (salary, bond, description, apply URL — fields with no other home) referencing the real `Company`. Creating a drive generates `PlacementEvent` rows (deadline, exam) carrying `driveId` — a field `PlacementEvent` had already reserved — so reminders, push and Google sync come for free |
| Static calendar | **Nothing to migrate** (an empty stub). The base calendar remains the only calendar |
| Static question bank | **Nothing to migrate** (an empty stub). The base question bank (filters, submission, approval flow) remains |
| `studentDB` data | `npm run migrate:legacy` (below) |

### Migrating existing data

```bash
cd server
npm run migrate:legacy                                                        # DRY RUN: reports, writes nothing
npm run migrate:legacy -- --legacy-uri=mongodb://host:27017/studentDB --apply
```
Idempotent (safe to re-run), never deletes anything, hashes plaintext passwords on import, converts inline base64 resumes to files. Resumes stored only as a remote URL cannot be recovered and are listed in the report. Ask migrated students to reset their password.

---

## 7. What has and has not been verified

**Verified by running it** against a real MongoDB, a real Express server and a real Firefox: the suites in §5.

**Not verified — do not assume it works until you have run it:**

- **The real Google OAuth round-trip and a real event landing in Google Calendar.** It needs your credentials. What *is* verified: the consent URL the browser is sent to (narrow scopes, exact redirect URI, offline access, account chooser, signed state), the callback rejecting forged state, and — against a fake client — all of the sync logic. Run the manual test in §3.
- **Browser push delivery.** The subscription endpoints and service-worker code exist and the prompt is correctly hidden without VAPID keys, but a push has never been delivered end to end.
- **PDF import against your college's real PDFs.** Verified on a generated PDF (case-insensitive email matching, roll-number fallback, unknown students reported rather than guessed). Real exports vary; scanned (image-only) PDFs are **not** supported — that needs OCR.
- **Production deployment** (HTTPS, reverse proxy, shared file storage if you run more than one server).

**Known limitations**
- The Admin UI is out of scope. `POST/PATCH /api/placement-drives` and `/api/admin/eligibility/*` are **provisional** endpoints so the Admin team has a working contract; `npm run admin` simulates admin actions for testing.
- JD and Apply remain the other team's: **View JD** in the event modal is a disabled placeholder (`client/src/services/jdApi.js`), and drives link out to the company's own application form. Migrated legacy "applied" jobs become `Application(APPLIED)` records so the calendar can see them.
- Resumes are on local disk; use shared storage if you run multiple API instances.
- A `REJECTED` student loses all stage-gated events for that company by design (it matches no forward stage).
- The reminder scheduler runs in-process (`node-cron`); with multiple API instances, run it on one.

---

## 8. Security notes

- Identity is always `req.user._id` from a verified JWT. No endpoint accepts a student id or email for private data.
- Passwords are bcrypt-hashed. `passwordHash` and the Google refresh token are `select: false` and never serialised.
- Registration can only create `role: 'student'`; the body's `role`/`_id` are ignored. JSON operator injection (`{"email": {"$ne": null}}`) returns a clean 400.
- Login and registration are rate limited per IP.
- Student-submitted questions are server-attributed and forced to `PENDING`; only `APPROVED` ones are visible to others (authors see their own pending items).
- Resumes: owner-only streaming endpoint, filename derived from the user id, path never exposed.
- The Google client secret and refresh tokens never leave the server.

---

## 9. Design

| Token | Hex | Role |
|---|---|---|
| Oat Silk | `#E2D8CB` | page background |
| Midnight Custard | `#022E4A` | navigation, primary text |
| Mulberry Kiss | `#56061D` | high-stakes events and primary actions |
| Blue Reverie | `#507593` | informational events, secondary accents |
| White | `#FFFFFF` | cards, modals, inputs |

Fraunces for headings, Public Sans for interface text. All colour, spacing, radius and shadow values live in `client/src/styles/tokens.css`; shared primitives (buttons, chips, banners, modals) are global so a component never depends on another page's stylesheet having loaded. The supplied OnCampus logo is in `client/public/brand/`, and the sidebar logo links to `/portal/calendar`.

---

## 10. Integration points for the Admin team

One file to import — it fans an event out to reminders, push and Google Calendar in a single call:

```js
import { onEventCreated, onEventUpdated, onEligibilityChanged, onEventCancelled }
  from '../services/audienceSyncService.js';
await onEventCreated(event);        // new PlacementEvent
await onEventUpdated(event);        // time/location/description changed → reminders retimed, Google patched in place
await onEligibilityChanged(event);  // roster or Application.status changed → newcomers added, dropouts removed
await onEventCancelled(event);      // drive called off
```
Also call `notifyStatusChange(application)` from `notificationService.js` when an application's status changes. Full contracts are in `ARCHITECTURE.md`.

## 11. Git workflow

One repository, short-lived branches off `develop`. Shared files (`server/src/models/`, `middleware/auth.js`, `client/src/styles/`, `client/src/components/`) change only via a PR that tags every module owner.
