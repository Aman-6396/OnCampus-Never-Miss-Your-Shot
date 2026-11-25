# Three-device demo setup

Use one laptop as the host for MongoDB, the API, and the client. The admin laptop and both student laptops connect to that same client URL; do not start a separate server or database on each laptop.

## On the host laptop

1. Start MongoDB and make sure `oncampus/server/.env` points to the host's local database, for example `MONGO_URI=mongodb://127.0.0.1:27017/oncampus`.
2. In `oncampus/server`, run `npm run dev`.
3. In `oncampus/client`, run `npm run dev`. Vite is configured to listen on the LAN interfaces and proxy `/api` requests to the host's API.
4. Run `ipconfig` and note the Wi-Fi adapter's IPv4 address, such as `192.168.1.25`.
5. If Windows Firewall asks, allow Node.js/Vite on the Private network. Keep the devices on the same non-guest Wi-Fi network.

## On all three laptops

Open `http://HOST-IP:5173`, replacing `HOST-IP` with the host laptop's IPv4 address. Use the same URL for the admin and both student accounts. The host laptop's API and MongoDB are shared, so a newly posted drive is saved once and announced to every registered student. Student notification badges and the Notifications page refresh every five seconds while open.

Use different student accounts for the two student devices. Registration and login state are stored separately in each browser. A new student receives in-app announcements for drives already in the database as well as new drives published after registration.

This development setup is intended for a classroom/demo LAN. Do not expose the development servers to the public internet.
