# ResolveOps API

The backend uses Express, MongoDB, and the existing bearer-token authentication. Start it with `npm start` from this directory after configuring `MONGODB_URI` and a `JWT_SECRET` of at least 32 characters. Public registration always creates a Reporter; roles are managed outside self-registration.

## Incidents

All incident endpoints require `Authorization: Bearer <token>`.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/incidents` | Create an incident from `title`, `description`, `category`, `impact`, and `urgency`. Reporter, status, priority, ID, assignment, and timestamps are server-managed. |
| `GET` | `/api/incidents` | List incidents with optional search, filters, sorting, and pagination. |
| `GET` | `/api/incidents/:id` | Read a visible incident and its activity. |
| `PATCH` | `/api/incidents/:id` | Update title/description on assigned incidents (engineer); admins may also change category, impact, and urgency. |
| `DELETE` | `/api/incidents/:id` | Delete an incident (admin only). |
| `PATCH` | `/api/incidents/:id/assign` | Assign to an IT Support Engineer (admin only), body `{ "assignedEngineer": "<userId>" }`. |
| `PATCH` | `/api/incidents/:id/status` | Change status (admin or assigned engineer); resolving requires non-empty `resolutionNotes`. |
| `POST` | `/api/incidents/:id/comments` | Add a comment to an incident visible to the caller. |

List query parameters: `search` searches incident ID, title, and description; `status`, `category`, `priority`, `impact`, `urgency`, `reporter`, and `assignedEngineer` filter exact values; `sort` accepts `createdAt`, `updatedAt`, `priority`, `status`, `slaDeadline`, or `title`; `order` is `asc` or `desc`; `page` starts at 1; `limit` defaults to 20 and is capped at 100. The response includes `data.incidents` and `data.pagination`.

Reporters can create, list/read their own incidents, and comment on their own incidents. IT Support Engineers can list/read incidents assigned to them, update their assigned incidents, change their status, and comment. Admins can read and modify all incidents, assign engineers, manage impact and urgency (priority is always derived), and delete.

## Priority and SLA rules

Priority is a deterministic rule-based result, not machine learning. Impact is the row and urgency the column:

| Impact \ Urgency | Low | Medium | High |
| --- | --- | --- | --- |
| High | P3 (Medium) | P2 (High) | P1 (Critical) |
| Medium | P4 (Low) | P3 (Medium) | P2 (High) |
| Low | P4 (Low) | P4 (Low) | P3 (Medium) |

Deadlines are P1: 4 hours, P2: 8 hours, P3: 24 hours, and P4: 48 hours. Creation starts the deadline. An active incident's priority change recalculates its deadline from the change time; a resolved/closed incident keeps its deadline. Resolving/closing reports `Resolved` for SLA status and records `resolvedAt`. Reopening a resolved/closed incident starts a new deadline at its current priority. An active incident is `Breached` at or after its deadline; before then it is `Approaching Deadline` when no more than 25% of its priority's SLA duration remains, otherwise `Within SLA`.

Every incident response includes `slaStatus`. Activity records include creation, assignment, status changes, comments, priority changes, and resolution, with an actor reference and timestamp.

## Dashboard

`GET /api/dashboard/summary?from=YYYY-MM-DD&to=YYYY-MM-DD` requires authentication. Every metric uses the caller's existing incident visibility: all incidents for Admins, reporter-owned incidents for Reporters, and assigned incidents for IT Support Engineers. The optional date range filters incident creation dates and is limited to 366 inclusive days.

The response includes total, active (`Open` + `In Progress`), critical (P1), resolved, active breach counts, distributions, and recent activity. SLA compliance is the count of incidents resolved by their authoritative deadline or still active with a future deadline divided by all incidents in the selected creation-date range; it is `null` when the denominator is zero. MTTR is the arithmetic mean of `resolvedAt - createdAt` for records with `resolvedAt`, reported in milliseconds and with a sample size; it is `null` if there is no resolved sample. The trend counts incident creation per UTC day and defaults to the last 30 days when no date range is supplied. Admins additionally receive active engineer workload. High-risk dashboard examples are evaluated from the nearest 200 active SLA deadlines and capped at 10.

## Explainable incident intelligence

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/intelligence/analyze` | Authenticated rule-based category, evidence-backed impact/urgency, matrix priority, troubleshooting and support specialization advice. Body `{ "title": "...", "description": "..." }`. |
| `POST` | `/api/intelligence/duplicates` | Authenticated potential duplicate review, restricted to incidents visible to the caller. |

Analysis uses explicit keyword and phrase rules; evidence is returned as reasons and recommendations are omitted when text is insufficient. It is not generative AI or trained machine learning. Duplicate detection normalizes text and computes TF-IDF vectors and cosine similarity. It compares only the 200 most recently updated incidents in the caller's scope, returns up to five results at or above 12% similarity, and never merges records.

## Engineer recommendations and SLA risk

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/admin/engineers` | Admin-only engineer directory and optional specialization list. |
| `PATCH` | `/api/admin/engineers/:id/specializations` | Admin-only validated specialization update, body `{ "specializations": ["Network"] }`. |
| `GET` | `/api/admin/incidents/:id/assignment-recommendations` | Admin-only explainable engineer scores and workload for one incident. Assignment still requires Admin approval through the existing `/api/incidents/:id/assign` endpoint. |
| `GET` | `/api/sla/risks` | Authenticated, role-scoped active SLA risk list; pagination uses `page` and `limit` (maximum 200). |

Engineer scores add 55 points for a category-specialization match, 25 minus 5 per active incident (minimum 0), 15 minus 5 per active P1 incident (minimum 0), and 5 when at least two resolved incidents match the category. The breakdown and reason strings accompany the score. SLA risk points are consumed SLA percentage plus 10 for P1 or 5 for P2, plus 10 when unassigned and 5 while still Open; 85+ is High Risk, 60+ is Attention Required, otherwise On Track. A passed authoritative deadline is Breached regardless of score. These are deterministic operational rules, not predictions.

## Knowledge base and notifications

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/knowledge/articles` | Search/filter published articles; Admins see all statuses, engineers see published articles and their own drafts. |
| `POST` | `/api/knowledge/articles` | Admin/Engineer creates a Draft from a resolved incident they can access. Article text is entered deliberately and is never copied from the source incident. |
| `POST` | `/api/knowledge/recommendations` | Authenticated, published-only TF-IDF/cosine related solutions. |
| `PATCH` | `/api/knowledge/articles/:id/status` | Author/Admin submits a Draft for review; only Admins can publish an In Review article. |
| `GET` | `/api/notifications` | Caller-owned, currently incident-visible notification records, unread count and opportunistic SLA deadline check. |
| `PATCH` | `/api/notifications/:id/read` | Mark one notification as read, only for its recipient and a currently visible incident. |
| `POST` | `/api/notifications/read-all` | Mark currently visible notifications as read. |

Article creation rejects common email, phone, SSN and secret/token patterns, including recognized AWS, Google, GitHub, GitLab, Slack and Stripe credential formats; the same screening runs again before publication. It requires a resolved source with a matching category. This screening is a safety aid, not a guarantee against every confidential detail, personal name or unrecognized credential format; authors and Admin reviewers must inspect content before publication. Knowledge articles and notifications use separate collections, so existing incident documents remain unchanged. Notification records have unique deduplication keys. Assignment, comments and status changes notify incident participants; SLA approaching/breach checks run when the authenticated notification endpoint is requested. There is no continuous background worker, so SLA notices are not generated while the application is not being accessed.

## Reports and CSV

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/reports/summary` | Admin-only filtered operational metrics and distributions. |
| `GET` | `/api/reports/summary.csv` | Admin-only CSV export of filtered aggregate statistics and distributions. |
| `GET` | `/api/reports/incidents.csv` | Admin-only CSV export with date, category, priority and status filters; capped at 5,000 incidents. |

CSV user-controlled fields are quoted and spreadsheet formula prefixes are neutralized. Reporter emails are excluded. Both report endpoints validate accepted filters and require Admin authorization.

## Backward-compatible data additions

User documents may now include an optional `specializations` string array (existing accounts default to an empty list). Knowledge articles and notifications are stored in their own collections. Notification deduplication and recipient/time indexes are created by Mongoose when the API connects; no existing incident documents are rewritten.

## Tests

Run the server test suite from the repository root with `npm --prefix server test`. Tests use isolated in-memory MongoDB instances and do not require production credentials.
