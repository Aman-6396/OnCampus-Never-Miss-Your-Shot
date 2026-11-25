# Connect real email and Google Calendar

Use the same MongoDB database for the admin and students. Student registration stores the student's submitted email and a password hash in MongoDB. Notifications are sent to that saved email address. The sender mailbox is configured separately on the API server. MongoDB keeps records when Windows shuts down; it does not clear them automatically. The example `MONGO_URI` uses a fresh `oncampus_live` database so the old demo records remain separate. MongoDB creates this database on the first write. Do not run `npm run seed` for the live/presentation database: that command clears and recreates its target database and fills it with demo data.

On Windows, when MongoDB was installed as a service with startup type **Automatic**, it starts in the background after each reboot. You do not need to run the admin setup again after shutdown. You will need to start the OnCampus API and client again unless you separately configure them as Windows services.

## 1. Create or update your admin login without clearing student data

1. In `oncampus/server/.env`, set `ADMIN_EMAIL` to the email you want to use to sign into the admin panel, `ADMIN_PASSWORD` to a new password, and optionally `ADMIN_NAME`.
2. In PowerShell, go to the server folder and run `npm run admin:setup`.
3. Remove `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env` after it says the admin account was created or updated. This command only creates or updates that admin account; it does not clear the database.
4. Sign in at `/login` with that email and password, then choose **Admin**.

Use a separate mailbox for the sending identity if preferred. The admin panel login address and the notification sender address do not have to be the same.

## 2. Configure the placement-cell sender mailbox

For a Gmail sender mailbox:

1. Sign in to the mailbox you want OnCampus to send from. Turn on Google 2-Step Verification and create an App Password. Use that App Password for SMTP; do not use the mailbox's normal password. Remove the spaces Google displays in the App Password before putting it in `.env`. Google requires 2-Step Verification for App Passwords. See [Google's App Password instructions](https://support.google.com/accounts/answer/185833).
2. In `oncampus/server/.env`, set these values (replace the examples with the sender mailbox and generated App Password):

   ```ini
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=465
   SMTP_SECURE=true
   SMTP_USER=placement.sender@gmail.com
   SMTP_PASS=the_16_character_app_password
   SMTP_FROM_EMAIL=placement.sender@gmail.com
   SMTP_FROM_NAME=OnCampus Placement Cell
   ```

3. Save `.env` and restart the API server.
4. From `oncampus/server`, run `npm run email:test -- your-own-address@gmail.com`. You should receive a test message. If it fails, check the API output and verify the App Password and SMTP values.
5. Register a student using an email inbox you can access. Send a test broadcast from the admin panel. The in-app notification and email should arrive at the student's registered address.

The app currently checks the format of the student's email but does not send an email verification code; phone verification is a separate registration check. Make sure students enter an address they own. SMTP delivery is best-effort: a mail failure does not remove the in-app notification. For sending to a large real student population, use an approved transactional email service and the college's domain rather than a personal Gmail account.

## 3. Enable Google Calendar OAuth

The Google Calendar button starts an OAuth flow for each student. The project owner sets up the OAuth client once; each student then connects their own Google account from **Calendar → Connect Google Calendar**. The placement-cell Gmail SMTP password is not used for Google Calendar.

1. Open [Google Cloud Console](https://console.cloud.google.com/), create/select a project, then enable **Google Calendar API**.
2. Configure the OAuth consent screen. While the app is in testing, add each Google account that will connect as a test user.
3. Create an OAuth client ID with application type **Web application**.
4. Add this exact authorized redirect URI:

   ```text
   http://localhost:5001/api/google/callback
   ```

   The URI must match exactly, including scheme, port, and path. Google documents the server-side OAuth setup and exact redirect matching [here](https://developers.google.com/identity/protocols/oauth2/web-server).

5. Copy the OAuth client ID and client secret into `oncampus/server/.env`:

   ```ini
   GOOGLE_CLIENT_ID=your_client_id
   GOOGLE_CLIENT_SECRET=your_client_secret
   GOOGLE_REDIRECT_URI=http://localhost:5001/api/google/callback
   CLIENT_URL=http://localhost:5173
   ```

6. Restart the API and refresh the student's Calendar page. The connection button should now be enabled. Click it, choose the student's Google account, and approve calendar access. OnCampus will sync eligible events for that student; Google Calendar's own notification settings control phone alerts.

If the button still says setup is required, the API did not load both Google values from `server/.env` or was not restarted. If Google shows `redirect_uri_mismatch`, make the redirect URI in Cloud Console and `.env` identical. If Google reports that the app is in testing, add that student account as a test user. Use an HTTPS public callback URL and update `CLIENT_URL` before deploying outside localhost; localhost only works on the same computer.

## Keep credentials private

Keep `server/.env` only on the machine running the API. It is ignored by Git and is not included in the project ZIP. Never paste SMTP passwords, App Passwords, Google client secrets, or JWT secrets into chat, screenshots, or source files. Every laptop that runs its own copy needs its own local `.env`; for simultaneous use across devices, host one API and one shared MongoDB database and have all devices use that same deployed app.

## Put the demo online for multiple laptops

The included `render.yaml` deploys the frontend and API together as one website. The API serves the built React app, so every laptop uses the same URL and the browser uses the same API/database. MongoDB itself must be hosted separately (for example, MongoDB Atlas); do not put a `127.0.0.1` URI in the hosted service.

1. Create a private GitHub repository. Upload the contents of this `oncampus` folder to the repository root, including `render.yaml`, `client`, and `server`. Never upload `.env`, `node_modules`, or uploaded resumes.
2. In MongoDB Atlas, create a cluster, create a database user with a strong password, and copy the application connection string. Add an Atlas network access rule that allows the hosted API to connect. The Atlas documentation explains its IP access list and application connection setup: [Atlas access list](https://www.mongodb.com/docs/atlas/security/add-ip-address-to-list/) and [connection strings](https://www.mongodb.com/docs/manual/reference/connection-string/).
3. In Render, create a new Blueprint from that GitHub repository and deploy the included `render.yaml`. When asked for `MONGO_URI`, paste the Atlas connection string and replace its sample database name with `oncampus_live`. Render generates `JWT_SECRET` and assigns a public website URL. Its Blueprint flow supports secret prompts and generated values [as documented here](https://render.com/docs/blueprint-spec).
4. Open the Render service's Environment settings and add the SMTP variables from Section 2. Add Google OAuth values from Section 3, and use the deployed website URL in the callback, for example `https://YOUR-SERVICE.onrender.com/api/google/callback`. Add that exact callback URI to the Google OAuth web client. Render's web-service URL is public HTTPS [per its documentation](https://render.com/docs/web-services).
5. The Blueprint sets `NODE_ENV=development` so this student demo can use the browser-visible local OTP fallback without paid SMS. This is for a classroom demo only: it does not prove a phone number belongs to a student. For real student-account verification, configure Twilio Verify and use `NODE_ENV=production`.
6. Run the admin setup command once with the hosted database connection string configured locally in `server/.env`, so it creates the admin in the same Atlas database. Remove the temporary `ADMIN_EMAIL` and `ADMIN_PASSWORD` afterward. Do not run `npm run seed` against Atlas.
7. Open the Render website URL on the admin laptop and all student laptops. Everyone now shares the same student accounts, drives, applications, notifications, and calendar events. Students still connect their own Google accounts individually.

On Render's free web service, the app can sleep after inactivity and the first visit may take time to wake it; use an always-on hosting plan for a presentation that needs immediate first access. Resume files are stored on the API server's disk in this project, so configure persistent/shared file storage before relying on uploaded resumes online.
