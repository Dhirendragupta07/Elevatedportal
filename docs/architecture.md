# Architecture and API notes

The same Express process serves public HTML, CSS, images, locally hosted font assets, native ES modules and a same-origin JSON API. No browser module connects directly to MySQL. `routes/pages.js` composes literal HTML partials into the layout. Data arrives through Fetch; all mutable data is persisted in MySQL. Material changes use one checked-out connection and a transaction.

## Relationships

- `users` is the authentication principal. Each seeker has one `job_seekers` extension, and an employer has one `employers` extension linked to one `companies` record. Agencies use the employer workflow. Administrators are created by a trusted CLI or demo setup, never by public registration.
- `education`, `experience`, `certifications` and `resumes` belong to one seeker. `profile_images` holds one re-encoded image per owner. A submitted résumé version is immutable, so later profile uploads do not replace earlier applications.
- `jobs` reference an employer and `job_categories`. The associated company is resolved via the employer. `skills` is a dictionary joined by `job_skills` and `seeker_skills`. `seeker_interests` joins seekers to categories. Skill and interest data are not stored as comma-separated database fields.
- `saved_jobs` has a composite key. `applications` has a unique `(job_id, seeker_id)` key and a composite `(resume_id, seeker_id)` reference. The application workflow checks the open job inside the write transaction. The unique key remains authoritative for simultaneous submissions.
- An application can have one scheduled `interviews` record. Scheduling updates or replaces that record. Moving to another status removes the active appointment. History of communicated updates is retained in `notifications`. Status `Selected` sets `selected_at`; changing away clears it.
- `notifications` supports per-user read state. `email_outbox` records delivery tasks, including optional links to a user or a newsletter subscriber. `newsletter_subscribers` has a unique email and a separate random unsubscribe key. `inquiries` tracks contact requests and administrative replies.
- `testimonials`, `articles` and `site_content` drive the public pages. `activity_log` records important actions without storing password fields. `sessions` stores expiry and session JSON under a hash of the session ID. `password_resets` holds only a digest and expiry for a reset secret.

### Invariants

`job_catalog` is the single visibility rule for discovery, public counts, applications and recommendations. The user must be active; company and job must both be approved; the job must be enabled; its inclusive deadline may not be in the past. A verified badge is a separate administrative decision. Category deletion is restricted while a job references it. Identity and application deletes cascade to the relevant child records as specified in the schema. Company account deletion also removes the owning company in a transaction.

Matching gives four points for each shared skill and three points for a selected category. It excludes jobs the seeker already applied to, then breaks ties by posting date and ID. With no interests or skills it shows recent vacancies. Profile completion is weighted: personal details 20%, headline 10%, objective 10%, photo 5%, education 10%, work experience 10%, skills 15%, résumé 15% and interests 5%. Certifications are optional.

## API map

Routes below are relative to `/api`. Start with `GET /session`. It returns `{user, csrf, categories, options, site}`. Preserve the session cookie, and send the returned `csrf` in `X-CSRF-Token` on all writes. The token changes when the authenticated session is regenerated. Use `application/json` except for file forms, which use `multipart/form-data`. The frontend lets Fetch generate the multipart boundary. Lists use `page` (1-based) and normally return `{items, total, page, pages}`.

| Access | Endpoints |
| --- | --- |
| Public discovery | `GET /home`, `/jobs`, `/jobs/:id`, `/suggestions`, `/companies`, `/companies/:id`, `/articles`, `/articles/:id` |
| Public communication | `POST /contact`, `/newsletter`, `/unsubscribe` |
| Account | `POST /auth/register`, `/auth/login`, `/auth/logout`, `/auth/forgot`, `/auth/reset`; `PUT /auth/password`, `/auth/preferences` |
| Signed-in | `GET /dashboard`, `/notifications`; `PATCH /notifications/read`; access-checked `GET /images/:id` and `GET /resumes/:id` |
| Seekers | `GET/PUT /profile`, `POST /profile/uploads`, `GET /resumes`, `GET /saved`, `PUT /saved/:jobId`, `POST /applications` |
| Applications | `GET /applications`, `/applications/:id` scoped by user. Approved employers can `PATCH /applications/:id` and `POST /applications/:id/message` for their own jobs. Admins can `GET /applications/report.csv`. |
| Employer | `GET/PUT /manage/company`, `POST /manage/jobs` |
| Employer or admin | `GET /manage/jobs`, `GET/PUT/PATCH/DELETE /manage/jobs/:id`; only admins can change approval or featured flags |
| Admin company review | `GET /admin/employers`, `GET/PUT/PATCH /manage/companies/:id` |
| Admin accounts | `GET /admin/users`, `PUT/PATCH/DELETE /admin/users/:id` |
| Admin CMS | `PUT /admin/site`, `GET/POST /admin/content/:type`, `PUT/DELETE /admin/content/:type/:id`, where `type` is `categories`, `articles` or `testimonials` |
| Admin communication | `GET /admin/subscribers`, `/admin/subscribers.csv`, `DELETE /admin/subscribers/:id`, `POST /admin/newsletter`, `GET /admin/inquiries`, `POST /admin/inquiries/:id/reply` |
| Admin reports | `GET /admin/reports`, `/admin/reports.csv` |

**Search:** `q`, `location`, `category` (ID), `company` (ID), `min`, `max`, `level`, `type`, `education`, `workplace`, `days`, `sort` (`salary` or `deadline`, otherwise newest), `page`. A title search also checks employer, category and required skills. `GET /suggestions?field=location&q=...` searches cities; use `field=q` for titles, skills and employers.

**Stage changes:** `Pending`, `Under Review`, `Shortlisted`, `Interview Scheduled`, `Selected`, `Rejected`. A scheduled interview also needs `scheduled_at` (future ISO timestamp), `location` and optional `notes`. The browser converts local input to an instant. MySQL connections, expiration checks and report buckets use UTC.

**Errors:** the API returns a non-2xx response and `{error, field?}`. Form validation normally uses 422; 401 requires a session; 403 indicates authorization or session checks failed; 404 covers missing or inaccessible resources; 409 reports conflicting state; 429 is rate limiting. Internal errors do not expose SQL or credentials.

## Operational notes

Bcrypt hashes passwords with cost 12. Inputs are capped at 72 UTF-8 bytes to avoid bcrypt truncation. Sessions rotate at login and password changes, and account status and a session version are checked on signed-in requests. Blocking an account or resetting a password invalidates old sessions. Sessions roll for eight hours. Same-site cookies are the default. `ALLOW_EMBED=true` is intended only for a trusted development preview and uses Secure, partitioned cookies on HTTPS.

PDFs and images go through Multer memory limits and server-side validation. Documents are checked for extension, MIME, PDF structure, page count, encryption and selected active-content features. Private downloads are served as attachments, not inline HTML. These checks do not replace an enterprise malware scanner. The outbox provides retryable, at-least-once delivery; SMTP delivery is not a guarantee of final inbox placement. Use a scheduler or external worker with the same claim semantics if the API is not kept running continuously.
