# OnCampus — Never Miss Your Shot

OnCampus is a unified campus placement portal built with React, Express, and MongoDB that combines drive tracking, schedules, automated reminders, Google Calendar sync, a company question bank, and student profile/resume management in one place.

```text
oncampus/
├── client/           # React 18 + Vite + React Router + Axios
├── server/           # Node + Express + Mongoose, JWT auth, node-cron scheduler
├── ARCHITECTURE.md   # Schemas, API contracts, sync orchestration, merge decisions
└── README.md
```

## 1. Run it locally

Requires Node 18+ and MongoDB 6+.

```bash
# --- MongoDB ---
mongod --dbpath ./data

# --- Backend ---
cd server
cp .env.example .env
npm install
npm run dev                   # http://localhost:5001/api

# --- Frontend (second terminal) ---
cd client
npm install
npm run dev                   # http://localhost:5173
```

The Vite dev server proxies `/api` to `http://localhost:5001`. Sign in at `http://localhost:5173/login`.

### Access & Live Data Model
* **Admin side:** Managed via the dedicated official admin account (`oncampus04@gmail.com`) to create drives, update schedules, and manage recruitment rounds.
* **Student side:** Student data is collected dynamically in real time as students open the shared portal link, register, and log in to fill in their profiles.

## 2. Environment variables

Create a `.env` file inside `server/` based on `server/.env.example`:

| Variable | Required | Description |
| :--- | :--- | :--- |
| `MONGO_URI` | **Yes** | MongoDB connection URI |
| `JWT_SECRET` | **Yes** | Secret key used to sign and verify JWT tokens |
| `PORT` | No | Port on which the Express backend runs |
| `CLIENT_URL` | No | Frontend URL for CORS and OAuth return redirects |
| `GOOGLE_CLIENT_ID` | For Sync | OAuth 2.0 Client ID for Google Calendar integration |
| `GOOGLE_CLIENT_SECRET` | For Sync | OAuth 2.0 Client Secret (kept strictly server-side) |
| `GOOGLE_REDIRECT_URI` | For Sync | Authorized OAuth callback endpoint |
| `REMINDER_CRON` | No | Cron schedule interval for checking and sending reminders |
| `RESUME_UPLOAD_DIR` | No | Local directory path for storing uploaded student PDFs |

## 3. Google Calendar — Google Cloud Console setup

Everything except Google sync works without these credentials. Without credentials, the Connect Google Calendar button shows `"Google Calendar is not set up on this server yet"`.

1. Open [Google Cloud Console](https://console.cloud.google.com) and create or select a project.
2. Go to **APIs & Services → Library**, search for **Google Calendar API**, and enable it.
3. Open **Google Auth Platform (OAuth consent screen)** → set App name to **OnCampus**, User support email, and Audience to **External**.
4. Under **Data Access → Add or remove scopes**, add only:
   * `https://www.googleapis.com/auth/calendar.events`
   * `https://www.googleapis.com/auth/userinfo.email`
5. Under **Audience → Test users**, add your tester email addresses.
6. Go to **Clients → Create client → Web application** and configure:
   * **Authorised JavaScript origins:** `http://localhost:5173`
   * **Authorised redirect URIs:** `http://localhost:5001/api/google/callback`
7. Copy the **Client ID** and **Client secret** into `server/.env` and restart the server.

### Manual Google Calendar test
1. Start MongoDB, backend, and frontend, then sign in and open `/portal/calendar`.
2. Click **Connect Google Calendar**, select your Google account, and grant Calendar permission.
3. Confirm the card shows **Google Calendar connected** with the authorised email and that upcoming eligible events appear on [Google Calendar](https://calendar.google.com) in `Asia/Kolkata` with 1-day and 2-hour popup reminders.
4. From `server/`, test admin updates to verify live patching, cancellation, and eligibility removal without duplicates:
   ```bash
   npm run admin -- list Infosys
   npm run admin -- move '^Online assessment$' 25
   npm run admin -- cancel '^Results announced$'
   npm run admin -- status <student-email> Infosys REJECTED
   npm run admin -- status <student-email> Infosys INTERVIEW_SELECTED
   ```
5. Disconnect and reconnect to confirm no duplicate entries are created.

## 4. Browser push (optional)

```bash
cd server && npx web-push generate-vapid-keys
```

Add both keys to `server/.env` and restart. The **Enable Notifications** card on `/portal/calendar` appears when VAPID keys are set and the browser supports push (requires HTTPS or `localhost`).

## 5. Automated tests

With MongoDB running (`cd server`):

```bash
npm run dev           # in another terminal for HTTP/E2E suites
npm test
```

| Command | What it verifies |
| :--- | :--- |
| `npm run verify` | Stage-based eligibility funnel and reminder matching |
| `npm run test:google` | Google Calendar insert, patch, delete, timezone, reminders, and duplicate prevention |
| `npm run test:migration` | Legacy import dry-run/apply, password hashing, and base64-to-disk resume conversion |
| `npm run e2e` | Full HTTP checks for auth, profile privacy, drives, questions, shortlisting, and reminder retiming |

## 6. How the two projects were merged

The React/MERN project (JWT auth, eligibility, notifications, Google sync) served as the base, absorbing the static HTML files (`profile.html`, `jobs.html`, `calendar.html`, `questionbank.html`):

| Legacy Feature | Merged Implementation |
| :--- | :--- |
| Static `Student` model & OTP login | Replaced by `User` model with `bcrypt` hashing and JWT authentication |
| Static `profile.html` | Rebuilt in React at `/portal/profile` backed by a `Profile` collection linked to `User` |
| Email/ID-based profile routes | Replaced by owner-isolated `GET/PUT /api/profile/me` using JWT identity |
| Base64 resumes in MongoDB | Replaced with `multer` disk storage (PDF-only, 8 MB limit) and owner-only streaming |
| `Job.js` | Normalised into `PlacementDrive` linked to `Company` with generated `PlacementEvent` rows |
| Static calendar & question bank | Kept in the dynamic React calendar and moderated question bank |

### Migrating existing data
```bash
cd server
npm run migrate:legacy                                                        # Dry-run report only
npm run migrate:legacy -- --legacy-uri=mongodb://host:27017/studentDB --apply
```

Idempotent, non-destructive, hashes plaintext passwords, and writes inline base64 resumes to disk.

## 7. What has and has not been verified

* **Verified:** Automated suites in §5 against live MongoDB and Express instances.
* **Not verified:**
  * Live Google OAuth round-trip and real event creation in Google Calendar with your credentials (§3).
  * End-to-end browser push delivery with active VAPID keys.
  * Parsing edge cases on real college PDFs (scanned image-only PDFs require OCR).
  * Multi-instance production deployment with HTTPS and shared file storage.
* **Known limitations:**
  * Admin actions use provisional endpoints (`/api/placement-drives`, `/api/admin/eligibility/*`) and CLI scripts.
  * External company application links open outside the portal; `REJECTED` students lose downstream company events.
  * Resumes and the `node-cron` scheduler run locally on a single server instance.

## 8. Security notes

* Identity always comes from `req.user._id` via a verified JWT; no endpoint accepts a student ID or email for private data.
* Passwords use `bcrypt` hashing; `passwordHash` and Google refresh tokens are `select: false` and never serialised.
* Registration only creates `role: 'student'`; login/registration are rate-limited per IP, and JSON operator injections return `400`.
* Submitted questions default to `PENDING` until approved; resumes stream only to their owner without exposing file paths.

## 9. Design

| Token | Hex | Role |
| :--- | :--- | :--- |
| Oat Silk | `#E2D8CB` | Page background |
| Midnight Custard | `#022E4A` | Navigation, primary text |
| Mulberry Kiss | `#56061D` | High-stakes events and primary actions |
| Blue Reverie | `#507593` | Informational events, secondary accents |
| White | `#FFFFFF` | Cards, modals, inputs |

Uses **Fraunces** for headings and **Public Sans** for UI text, with shared tokens in `client/src/styles/tokens.css`.

## 10. Integration points for the Admin team

Import `audienceSyncService.js` to fan event changes out to reminders, push, and Google Calendar in one call:

```javascript
import {
  onEventCreated,
  onEventUpdated,
  onEligibilityChanged,
  onEventCancelled
} from '../services/audienceSyncService.js';

await onEventCreated(event);        // New PlacementEvent
await onEventUpdated(event);        // Schedule/location/description changed -> retimes reminders & patches Google
await onEligibilityChanged(event);  // Roster/status changed -> adds eligible, removes dropouts
await onEventCancelled(event);      // Drive cancelled -> removes events
```

Call `notifyStatusChange(application)` from `notificationService.js` on application status updates. Full contracts are in `ARCHITECTURE.md`.

## 11. Git workflow

* Single repository with short-lived branches off `develop`.
* Shared files (`server/src/models/`, `middleware/auth.js`, `client/src/styles/`, `client/src/components/`) require a PR tagging module owners.
