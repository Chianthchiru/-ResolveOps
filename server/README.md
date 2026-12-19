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

`GET /api/dashboard/summary` requires authentication and returns counts, category/priority/status distributions, active SLA breaches, average resolution time in milliseconds (`averageResolutionTimeMs`, or `null` when no incident has resolved), and up to 10 latest activity entries. Every aggregate is restricted to the same incidents visible to the caller: all incidents for Admins, reporter-owned incidents for Reporters, and assigned incidents for IT Support Engineers. Statistics are calculated from MongoDB, not generated or seeded.

## Tests

Run the server test suite from the repository root with `npm --prefix server test`. Tests use isolated in-memory MongoDB instances and do not require production credentials.
