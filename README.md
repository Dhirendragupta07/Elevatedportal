# Elevate Workforce Solutions · Job Portal

A working recruitment application for job seekers, employers, recruitment agencies and administrators. The UI uses HTML5, custom responsive CSS, vanilla JavaScript ES modules and Fetch. Express serves both the pages and the API. **MySQL is required**; there is no browser-only or in-memory data fallback.

**Start here:** Open the `job-portal` folder in VS Code, install the dependencies, and choose either an existing MySQL service or the included optional Docker Compose service. The app does not need a separate frontend server.

## 1. Requirements

- Node.js **20.19 or newer** and npm. Use a supported Node LTS for deployment.
- **MySQL 8.0.19+** with InnoDB and `utf8mb4` (tested with MySQL 8.4). This script targets MySQL, not MariaDB.
- VS Code with the built-in JavaScript debugger. A recent browser with JavaScript and cookies enabled.
- Optional: Docker with Compose v2 for local MySQL, SMTP access for actual inbox delivery, Playwright Chromium for browser tests.

## 2. Install and configure

In the directory containing `package.json`, run:

```sh
npm ci
npm run env:init
```

`env:init` creates a private `.env` from `.env.example`, with a random database password and session secret. It **does not overwrite** an existing `.env`. The source archive intentionally omits all live credentials and mail files. If the project was moved from another machine, replace any machine-specific `.env` first.

Choose **one** of the following database options.

### A. MySQL is already installed

Start MySQL. Using a local database administrator in MySQL Workbench or the MySQL CLI, run the following **development** setup. Keep the generated password in a password manager.

```sql
CREATE DATABASE IF NOT EXISTS elevate_portal
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER 'elevate'@'127.0.0.1' IDENTIFIED BY RANDOM PASSWORD;
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES,
      CREATE VIEW, SHOW VIEW, DROP
  ON elevate_portal.* TO 'elevate'@'127.0.0.1';
```

For an existing database account, skip `CREATE USER` and grant access to that account instead. Match the MySQL account host to the network you actually use. In `.env`, set `DB_HOST=127.0.0.1`, `DB_PORT=3306`, `DB_NAME=elevate_portal`, `DB_USER=elevate` and `DB_PASSWORD` to the password returned by MySQL. Quote values containing `#`, whitespace or punctuation as needed. Leave `DB_SOCKET` unset for TCP.

```sh
npm run db:init
```

This loads [database/schema.sql](database/schema.sql), substituting the configured database name. For a manual install, execute that file in MySQL Workbench, or use `SOURCE /absolute/path/to/job-portal/database/schema.sql;` in the MySQL CLI. The unmodified SQL targets `elevate_portal`. Use either import method, not both.

### B. Start MySQL using Docker Compose

With the freshly generated `.env` from step 2:

```sh
docker compose up -d --wait mysql
npm run db:init
```

Compose runs **only MySQL 8.4**, on the loopback interface, with a named data volume. If port 3306 is already in use, set `DB_PORT=3307` in `.env` before starting it. Container credentials are created when the volume is first initialized. Changing the file alone does not change a password in an existing volume. `docker compose stop` stops MySQL without clearing the volume.

## 3. Add accounts and start the server

### Demo installation

```sh
npm run db:seed
npm start
```

Open **http://localhost:3000**. The seed command requires an empty development database and refuses production. It creates dated, fictional records with PDFs, listings, companies, applications, interviews, advice articles, testimonials and content to review. The initial dataset has 135 live listings, 10 categories, 25 companies (one awaiting review), 36 seekers, 138 applications and one administrator. Counts and deadlines are read from MySQL, not constants in the UI.

### Test credentials

The demo seeder prints a separate randomly generated password for each account **once in the terminal**. Save the three passwords when it finishes. Only bcrypt hashes are written to the database. An existing hosted preview has separate credentials supplied with the handoff; they will not work against a new seed.

| Account | Sign-in page | Email | Password |
| --- | --- | --- | --- |
| Job seeker · Maya Patel | `/login` → Job Seeker | `seeker@elevate.example` | `seeker` row from `db:seed` |
| Employer · Google demo | `/login?role=employer` | `employer@elevate.example` | `employer` row from `db:seed` |
| Administrator | `/admin/login` | `admin@elevate.example` | `admin` row from `db:seed` |

Use different browser profiles or private windows for simultaneous roles. A regular browser session holds one account. If you lose a local demo password, use **Forgot password** and open the latest private `.eml` in `storage/mail/` on the development machine. Never upload actual candidate information to a shared demo.

### Empty installation without example accounts

Skip `db:seed`. In a trusted interactive terminal, run:

```sh
npm run admin:create
npm start
```

The CLI prompts for an administrator name, email, phone and password with confirmation. Public registration accepts only seekers and employers. Initialize content, approve registered companies and approve postings using `/admin`. Do not use the demo seed on a live site.

## 4. VS Code workflow

1. Choose **File → Open Folder** and select the extracted `job-portal` directory, not its parent.
2. Use **Terminal → New Terminal** to run the install, database and account steps above. Alternatively, use **Terminal → Run Task** for the included setup tasks.
3. Press **F5** and select **Elevate: Express server**, or run `npm run dev` for automatic Node restarts on server changes. Run only one of these at a time.
4. Browse to `http://localhost:3000` (or your configured port). Change `APP_ORIGIN` if the public URL changes. Refresh the browser after editing client JavaScript, CSS or HTML.
5. Set breakpoints in `controllers/` or `services/`. Stop the server with **Shift+F5** or **Ctrl+C** in the terminal.

Do not open `views/index.html` directly and do not use a static Live Server extension. The shared layout, templates, session, uploads and API are handled by Express. There is no JS bundling or frontend build step.

## 5. Try the full hiring workflow

1. **Employer** — Register a company or recruitment agency. Add its logo under Company Profile. Post a role with a future deadline, annual salary in USD, location, work arrangement and comma-separated skills. It enters the review queue.
2. **Admin** — Under Employers, review the company, choose **Approved**, optionally enable its verified badge, and save. Under Job Listings, review the job and select **Approve job**. A company and its jobs are reviewed separately. A blocked employer, an unapproved company, a paused listing or an expired deadline hides the vacancy.
3. **Seeker** — Add education, experience, certifications, skills and interests. Use **Upload files** for a photo and PDF and **Save profile** for the other fields. Search the job title or skills, save the role, open the details and apply with an existing résumé or a new PDF. Submission closes off a second application to the same job.
4. **Employer** — Open Applications → Review. View qualifications, download the submitted résumé, read the letter and update the stage. Selecting **Interview Scheduled** opens the date, meeting location and notes. Send a message from the same dialog.
5. **Seeker** — Check My Applications and Notifications. Interview times display in the browser’s local time. Settings controls email preferences and password changes.
6. **Admin** — Inspect Reports & Analytics, export monthly or filtered application CSVs, moderate accounts and jobs, update website content, publish advice, manage subscribers, compose a newsletter and reply to the contact inbox.

**Important behavior:** Employer edits to approved job details send the listing back for review. Changes to the company name, official email or website trigger another company review. Approval and the verified badge are distinct. The application deadline includes the entire UTC calendar day. Listings expire at the next UTC midnight without a cron task. Salary filters use interval overlap. Selected applications count as placements. Destructive deletions cascade to related records and are confirmed in the UI; pause a job or block an account to preserve history.

## 6. Email and files

The default `MAIL_MODE=file` generates actual MIME messages under `storage/mail/*.eml` **instead of sending to external addresses**. This works without a mail account. Open an `.eml` in a mail client to inspect the confirmation, invitation, message, newsletter or reset link. The directory is not served over HTTP. In-app notifications are stored separately and work regardless of mail delivery.

To send email, set the following in `.env` and restart the server. Use the sender and credentials issued by your mail provider, not demo account credentials.

| Variable | Meaning |
| --- | --- |
| `MAIL_MODE` | `smtp` for delivery, `file` for local development |
| `APP_ORIGIN` | Public site origin used in links, including `https://` in production |
| `MAIL_FROM` | Verified display name and sender address |
| `SMTP_HOST`, `SMTP_PORT` | Provider host and port, usually 587 or 465 |
| `SMTP_SECURE` | `false` for required STARTTLS on 587; `true` for implicit TLS on 465 |
| `SMTP_USER`, `SMTP_PASSWORD` | Provider credentials; omit authentication only for an authorized relay |

Application events and queued messages commit together. A worker claims pending mail every 3.5 seconds and retries temporary delivery failures, up to five attempts. Failed counts appear in the administrator overview. Password reset requests use direct transport, a hashed single-use token and a 30-minute expiry. A submitted PDF is a versioned, private MySQL `MEDIUMBLOB`, not a file in a public uploads directory. The owner, an approved employer with that specific submission, and admins can download it. Photos and logos are decoded, resized and re-encoded to WebP. Limits: **5 MB PDF, 1–50 pages; 3 MB JPEG/PNG/WebP, up to 20 megapixels**. Use `max_allowed_packet` of at least 16 MB.

## 7. Tests

```sh
npm test
```

The command always runs validation tests and reports the integration suite as skipped unless `TEST_DB_NAME` is set. For the complete suite use a **separate disposable MySQL database**, never your demo or live schema. From a MySQL administrator account, create `elevate_portal_test` with the same character set and grant the same development permissions on `elevate_portal_test.*` to your development user. Initialize it once, then run:

```sh
# macOS / Linux, in job-portal/
DB_NAME=elevate_portal_test npm run db:init
export TEST_DB_NAME=elevate_portal_test
npm test
npx playwright install chromium
npm run test:browser
```

```powershell
# Windows PowerShell, in job-portal/
$env:DB_NAME='elevate_portal_test'
npm run db:init
Remove-Item Env:DB_NAME
$env:TEST_DB_NAME='elevate_portal_test'
npm test
npx playwright install chromium
npm run test:browser
```

Both integration tests require a name ending in `_test` and refuse production. They use separate real sessions, local mail and an ephemeral Express listener. Test messages are under `storage/test-mail/`. The browser suite exercises employer signup, company approval, posting, mobile navigation, profile forms, search, bookmarking, PDF submission/download, interview scheduling, notifications, CSVs, content, contact, subscriptions and blocking. Tests may leave QA audit rows or files; recycle the isolated test database when appropriate.

## 8. Project map

| Path | Purpose |
| --- | --- |
| `server.js`, `app.js` | Server lifecycle, security headers, static assets, sessions, API and page routes |
| `views/` | Reusable layout, landing page, job search, directory, auth and dashboard shells |
| `public/css/` | Design system, mobile layouts, dashboard components and reduced-motion handling |
| `public/js/` | Vanilla ES modules for navigation, data fetching, forms, cards and role workflows |
| `public/images/`, `public/fonts/` | Local imagery, employer marks and Google Fonts |
| `routes/`, `controllers/`, `models/` | Route access rules, workflows, parameterized SQL and transactions |
| `services/`, `middleware/` | Input checks, private uploads, mail outbox, session store and authorization |
| `config/`, `database/schema.sql` | MySQL pool, option lists, 28 tables, keys, indexes and the publication view |
| `scripts/`, `tests/` | Configuration, schema and fixture setup, admin creation and test suites |
| `.vscode/`, `compose.yaml` | Debug launch, setup tasks and optional local MySQL container |

See [architecture and API notes](docs/architecture.md) for the data relationships and route map. See [asset credits](docs/assets.md) for fonts, icons and image sources.

## 9. Troubleshooting and deployment

- **Database connection denied:** verify that MySQL is running, that the account host matches `DB_HOST`, and that the account has privileges on `DB_NAME`. A configured `DB_SOCKET` overrides TCP. `DB_SSL_CA` can point to a trusted CA for remote MySQL TLS.
- **Missing `job_catalog`:** run `npm run db:init` with schema creation privileges. The view uses the invoker's permissions. Existing installations should use reviewed migrations for structural changes, not a blanket schema reset.
- **Session changed or expired:** reload the page and sign in again. Use the same hostname consistently. Plain HTTP development uses `COOKIE_SECURE=auto`. Set `TRUST_PROXY` only to the exact number of trusted reverse-proxy hops.
- **No jobs visible:** check the company approval, user status, listing approval, activation and deadline. The portal doesn't fabricate jobs when the database is empty.
- **Port conflict:** set `PORT` and `APP_ORIGIN` together, then restart Express. A shared preview is not a public production deployment.

### Before going live

Use a clean database and the admin CLI. Replace demo copy, contact details, external profiles and sample legal policies; review applicable employment, privacy and retention rules. Configure an HTTPS reverse proxy, `NODE_ENV=production`, `COOKIE_SECURE=true`, `ALLOW_EMBED=false`, a fresh session secret and valid SMTP settings. Use a least-privilege runtime database account (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) and separate schema credentials only during deployment (`DB_INIT_USER`, `DB_INIT_PASSWORD`). Back up and encrypt the database including uploaded documents. Keep `.env`, mail spools, logs and backups private. Add production file scanning, operational monitoring, email reputation controls and organization-specific identity checks before accepting real candidate records. For multiple server processes, use a shared rate-limit store. Test real SMTP deliverability, backups, load, accessibility and supported browsers in the intended environment.
