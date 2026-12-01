# Staff Management

Staff Management is a self-hosted web application with separate Admin and Employee Consoles. The versioned JSON API is shared by both consoles and supports a future Expo client.

## Run locally

Requires Node.js 24 or later. The local SQLite backend uses the built-in Node SQLite module.

```sh
cp .env.example .env
node --env-file=.env server.mjs
```

Open [Staff Management](http://localhost:3000). The demo seed runs when a new database is initialized with `DEMO=1`.

| Console | Username | Initial password |
| --- | --- | --- |
| Admin | `admin` | `Admin@12345` |
| Employee | `EMP-001`, `EMP-002`, `EMP-003` | `Welcome@2026!` |

Every new account must change its initial password. Cancelling or deactivating an employee account preserves its existing records. Deactivation and password resets invalidate that employee’s sessions.

## Database and configuration

The server creates `data/staff.sqlite` and runs the versioned SQL migrations in [migrations](migrations) on startup. Set `DATA_DIR` to a persistent directory. Attachments and photos are stored in the database and served through authorized download URLs. The default browser origin and bind address are `http://localhost:3000` and `127.0.0.1`. Configure `APP_ORIGIN`, `PORT`, and optionally `HOST` together when moving the server.

For a fresh private installation, omit `DEMO` and provide an `ADMIN_PASSWORD` of at least 12 characters through the runtime environment. The initialization password applies only to an empty database. With `NODE_ENV=production`, the server requires an HTTPS public origin and disables demo seeding. Terminate TLS at a reverse proxy and restrict direct access to the Node process. Use a single Node service with persistent disk and a tested SQLite backup and restore procedure. The data directory contains employee records and uploaded files.

## Workflows

- Create employees, edit contact and shift details, set effective dates for schedule overrides, print Code 39 ID cards, and reset passwords.
- Record attendance by entering the barcode value from the employee’s details and selecting check-in or check-out. Server-generated timestamps use the institution timezone for shift resolution.
- Correct attendance with a reason. The audit includes the actor, original values and replacement values.
- Assign tasks and review completion reports. A rejected report can be resubmitted, and the history remains available from task details.
- Submit and approve leave and timed permission requests. Approved intervals reduce the covered late arrival or early departure minutes. Full-day leave is represented in the daily report.
- Filter attendance by date range, employee, department or status. Export CSV or Excel SpreadsheetML, or use **Print / PDF** and save as PDF from the browser.
- Read notifications in the inbox. The running server checks deadlines and incomplete attendance every minute, and the inbox refresh also checks for updates.

## API for a future Expo app

The base path is `/api/v1`. All writes send JSON. Browsers use the same-origin HttpOnly session cookie. A native client sends `client: "native"` on login and stores the returned token in the device’s secure storage. Pass it as `Authorization: Bearer <token>` on subsequent requests. Sessions expire after eight hours. Handle HTTP 401 by returning to sign-in. The native client needs HTTPS in production.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/login`, `/logout` | Start or revoke a session |
| GET | `/me`, `/dashboard` | Profile, password-change requirement, and dashboard |
| POST | `/password`, `/profile` | Change password or update contact details and photo |
| GET | `/attendance?from=YYYY-MM-DD&to=YYYY-MM-DD` | Attendance history |
| GET | `/tasks`, `/tasks/history?id=…` | Assignments and submissions |
| POST | `/tasks/progress`, `/tasks/submit` | Start a task or submit completion |
| GET, POST | `/requests` | View or submit a request |
| POST | `/requests/cancel` | Cancel a pending request |
| GET | `/notifications` | Inbox |
| POST | `/notifications/read` | Mark inbox as read |
| GET | `/files/:id` | Authorized file download |

`POST /login` takes `username` and `password`. `POST /password` takes `current` and `password`. Task writes take `id`, with `description` and optional `file` for submission. Request creation takes `type`, `start_date`, `end_date`, `reason`, optional `file`, and `start_time` and `end_time` for timed requests. Files are JSON objects with `name`, `mime` and base64 `data`. The server validates permissions using the authenticated account. API errors return `{"error":"message"}`.

## Verification and scope

Run `node --test` to exercise the time calculations and the HTTP workflow on a fresh temporary database. The integration test requires loopback networking. It covers forced password changes, authentication and employee isolation, check-in and check-out, duplicate scans, late and overtime calculations, missing check-outs, mandatory uploads, rejection and resubmission, review history, approvals, notifications, attendance reporting, and session revocation.

This implementation uses native Node.js, browser JavaScript, CSS and SQLite. The recommended Next.js, PostgreSQL and Prisma stack, managed production storage, and a hosted production deployment remain outstanding. Production load and the restore procedure require verification in the deployment environment.

## Recover a forgotten local password

Run `node --env-file-if-exists=.env scripts/reset-password.mjs admin` in the project directory. For an employee, replace `admin` with their employee ID. In the hidden terminal prompt, enter a temporary password of at least 12 characters. The command revokes that account’s existing sessions. Sign in with the temporary password and choose a new one when prompted. Use the same `DATA_DIR` as the server.

## Android employee app

The separate Expo app in [mobile](mobile) uses the same Staff Management API. See the [Android setup and APK build guide](mobile/README.md).

## Temporarily open the employee portal on this Mac

Start the server with `LOCAL_OPEN_EMPLOYEE=EMP-004 node server.mjs` and open
`http://localhost:3000/`. Use the ID of the active employee whose portal should
open. This mode binds to localhost, rejects production configuration, and issues
browser-only sessions that end when the server stops. All browsers on this Mac
can open the chosen employee's portal while the mode is active.

Use **Sign out** or open `http://localhost:3000/?signin` to reach the normal sign-in
form. To restore password sign-in for everyone, restart with `node server.mjs`.

## Deploy from GitHub

The repository contains the Node backend and SQLite migrations. Deploy the root
Dockerfile on a container host that supports a persistent volume mounted at
`/data` and permits the container's Node user (UID 1000) to write to it. Route
HTTPS traffic to container port 3000 and set `APP_ORIGIN` to the public HTTPS
origin. Supply `ADMIN_PASSWORD` as a secret for first startup. The image defaults
to production mode. Keep demo and temporary localhost access disabled.

GitHub Pages serves static files. The staff portal requires a running backend
and persistent database, so use the GitHub repository as the deployment source
for the container host.


## Deploy to Netlify with hosted SQLite

This configuration serves the existing web UI from `public/` and runs the
`/api/v1` routes as a Node.js 24 Netlify Function. The function stores records
in a Turso SQLite database over TLS. Netlify's local function filesystem is
ephemeral. The Android app can use the deployed HTTPS origin as its API URL.

1. Push the complete source tree, including `app.mjs`, `lib/`, `migrations/`,
   `netlify/`, `netlify.toml`, and the root lockfile. Use **Import an existing
   project** in Netlify and select this repository. The build config lives
   at the repository root.
2. Create a new database on Turso's free plan. Set `TURSO_DATABASE_URL`
   and `TURSO_AUTH_TOKEN` as Netlify function environment variables.
3. Set `APP_ORIGIN` to the exact HTTPS Netlify origin without a trailing
   slash and set a unique `ADMIN_PASSWORD` of at least 12 characters as
   a function secret. Turn off demo and localhost open mode.
4. Deploy. On the first API request, the server applies SQL migrations and
   provisions the initial administrator. Sign in as `admin` and change the
   initial password. The new database starts empty of employee records.

Hosted uploads are capped at 3 MiB per file. Approved leave and attendance
calculations remain in the shared API. Reminder records are refreshed on
dashboard and inbox requests on Netlify. The local Node server also runs a
periodic reminder check. Netlify and Turso free tiers have usage limits, and
serverless requests can have a cold start.

Keep database tokens and admin passwords out of GitHub. The production portal
does not transfer data from the local SQLite file automatically.
