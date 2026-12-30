# TeamBoard

TeamBoard is an internal task board with employee attendance and task-level time tracking. The API uses NestJS 11, TypeScript, TypeORM and PostgreSQL 15.

## Run with Docker

From the repository root, run:

```sh
docker compose up
```

The first build installs dependencies. Once PostgreSQL is healthy, the local Compose app synchronizes the schema, seeds the demo and listens at `http://localhost:3000`. Restarting preserves the data in the `teamboard-data` volume.

## Run in development

Use Node.js 22 or newer and a PostgreSQL database dedicated to this exercise. To run just the database in Docker and the API on the host:

```sh
cp .env.example .env
docker compose up -d --wait db
npm install
npm run seed
npm run start:dev
```

For an existing PostgreSQL server, create an empty database and set `DATABASE_URL` in `.env` before seeding. TypeORM synchronizes the schema in development only. Set `TZ` to the team's IANA timezone.

Local `docker compose up` defaults to development, where an empty `JWT_SECRET` generates a temporary signing key. Tokens issued before an app restart become invalid when that key changes. Production mode requires a non-empty `JWT_SECRET`; the Docker image defaults to production, while Compose defaults to development for local testing. To run Compose in production, set `NODE_ENV=production` and provide `JWT_SECRET`.

Production startup runs the compiled TypeORM migrations before starting the API and skips demo seeding. Run `npm run migration:run` to apply migrations from TypeScript, or `npm run migration:run:prod` against the compiled production DataSource. The initial migration creates the current schema on an empty database. A follow-up migration converts historical time-entry durations from milliseconds to hours. Do not run the initial migration directly against a database whose schema was previously created by `synchronize`; review and baseline that existing schema first.

## Demo accounts

These accounts and demo records are created only by the local development seed. Production does not create demo users or an admin; initial administrator provisioning requires a separate setup path.

| Email | Role | Project owned |
| --- | --- | --- |
| admin@teamboard.test | Admin | Employee portal |
| alex@teamboard.test | Employee | Service desk |
| sam@teamboard.test | Employee | — |

The seed creates 30 tasks, 60 attendance records and 80 time entries. Sign in, then send the returned `accessToken` as a bearer token. Tokens expire after eight hours.

```sh
curl -s http://localhost:3000/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"alex@teamboard.test","password":"TeamboardDemo1"}'
```

## API

| Method | Path | Input or result |
| --- | --- | --- |
| POST | /auth/register, /auth/login | JSON body with email and password. New accounts have the employee role. |
| GET, POST | /projects | List owned projects with task counts, or create one with a name. |
| GET, PATCH, DELETE | /projects/:id | Read, rename or delete a project and its tasks. |
| POST | /projects/:id/archive, /projects/:id/restore | Archive or restore an owned project. Archived projects remain listed and readable but are read-only. |
| GET, POST | /tasks | List tasks in owned projects, or create a task with projectId and title. |
| GET, PATCH, DELETE | /tasks/:id | Read, edit or remove a task. Editable fields include title, status, priority and estimatedHours. |
| GET | /projects/:id/tasks | Query by page, limit, status and search. Returns items, total, page and limit. |
| POST | /attendance/clock-in, /attendance/clock-out | Record the current timestamp for the signed-in employee. |
| POST | /attendance/:attendanceId/corrections | Request a clock-out correction for your own closed attendance record with an offset timestamp and reason. |
| GET, POST | /attendance/corrections/pending, /attendance/corrections/:id/approve, /attendance/corrections/:id/reject | Admin-only correction review queue and decisions. Approval applies the submitted timestamp unchanged. |
| GET | /attendance/me | Personal records with optional from and to dates in YYYY-MM-DD format. |
| GET | /attendance/summary | Supply month as YYYY-MM for days worked, total hours and overtime. |
| GET | /attendance/team | Admin view for an optional date in YYYY-MM-DD format. Defaults to today. |
| POST, GET | /tasks/:id/time-entries | Log a pending entry with startedAt, endedAt and an optional note, or list the task's entries and review state. |
| GET, POST | /time-entries/pending, /time-entries/:id/approve, /time-entries/:id/reject | Admin-only pending review queue and approval decisions; rejection requires a reason. |
| PATCH, DELETE | /time-entries/:id | Edit and resubmit or remove your own rejected entry; pending and approved entries are read-only to employees. |
| GET | /tasks/:id/time-summary | Estimated, logged and remaining hours, plus entry count. |
| GET | /projects/:id/time-summary | Project total and breakdowns by employee and calendar day. |

The board belongs to the project owner. Owners and employees assigned to any task in the project can access task time tracking. Project summaries belong to the owner. Time-entry timestamps use ISO 8601 with an explicit UTC offset or Z. Task priority accepts low, normal and high. Task lists default to 20 items per page and accept up to 100.

Login is limited to 10 attempts per IP in 15 minutes, and registration to 5 attempts per IP in one hour. Limits are stored in process memory and reset when the API restarts; they are not shared across multiple API instances. The app uses Express `req.ip` and does not trust `X-Forwarded-For` by default. Behind a reverse proxy, requests will share the proxy IP until Express `trust proxy` is explicitly configured for the known proxy addresses or hop count; do not trust arbitrary forwarded headers.

New time entries are pending until an admin approves them; only approved, non-deleted entries count in summaries. The approval migration backfills existing entries as approved. Employees can revise or delete rejected entries; editing one resubmits it and clears its prior review decision.

## Test

With the seeded API running, use Node.js 22 or newer on the host:

```sh
npm test
```

The HTTP smoke tests create and remove a project and exercise a new employee's attendance flow. Each run leaves that employee and attendance record in the local database. Set `API_URL` to test a different API address. Run `npm run build` after installing dependencies to check the TypeScript build.
