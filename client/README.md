# ResolveOps frontend

ResolveOps is an incident and service management interface built with React and Vite. It uses the authenticated API in `server/`; all incident records, dashboard metrics, priority decisions, and SLA statuses come from that API.

## Run locally

1. Configure the backend by copying `server/.env.example` to `server/.env`, adding your MongoDB URI and a JWT secret of at least 32 characters, then start the server from the repository root:

   ```sh
   cd server
   npm install
   npm start
   ```

2. In another terminal, configure and start the frontend from the repository root:

   ```sh
   cd client
   npm install
   copy .env.example .env
   npm run dev
   ```

   The frontend uses `VITE_API_URL`, defaulting to `http://localhost:5000/api`. Set it in `client/.env` if the API runs elsewhere. Restart Vite after changing environment values.

3. Open the Vite URL shown in the terminal and register a Reporter account or sign in. Admin and IT Support Engineer accounts must be provisioned by an administrator; public registration always creates a Reporter.

## Supported workflows

The client uses the existing authenticated API for role-scoped incident search, creation, comments, permitted updates, status changes, and Admin deletion. The Command Center shows database-derived date-filtered metrics, operational trends, high-risk incidents, and Admin engineer workload. Incident creation includes explainable rule-based recommendations, TF-IDF duplicate review, and related published knowledge suggestions. The responsive Kanban board uses the existing authorized status API with keyboard-accessible controls and optional drag-and-drop.

Admins can manage engineer specializations, review weighted assignment suggestions, approve assignments, and export both filtered incident data and operational statistics as CSV. Admins and engineers can create knowledge drafts from resolved incidents they can access; publication requires an Admin review. The SLA monitor uses documented deterministic risk rules and authoritative SLA deadlines. Notifications persist in MongoDB, poll while the application is open, and check SLA deadlines when the notification API is accessed; no always-on worker is configured. Profile details remain read-only because the API has no profile update endpoint.

## Checks

Run from the repository root:

```sh
npm --prefix client run lint
npm --prefix client run build
npm --prefix server test
```
