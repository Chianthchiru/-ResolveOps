const assert = require("node:assert/strict");
const { after, before, beforeEach, test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const Incident = require("../models/Incident");
const User = require("../models/User");
const createDashboardRouter = require("../routes/dashboardRoutes");
const createIncidentRouter = require("../routes/incidentRoutes");
const notFound = require("../middleware/notFound");
const errorHandler = require("../middleware/errorHandler");

process.env.JWT_SECRET = "resolveops-isolated-test-secret-for-tests";

let mongo;
let users;

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});

after(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Incident.deleteMany({});
  await mongoose.connection.collection("incidentcounters").deleteMany({});
  await User.deleteMany({});
  users = {
    reporter: await createUser("Reporter", "reporter@example.com"),
    anotherReporter: await createUser("Reporter", "another@example.com"),
    admin: await createUser("Admin", "admin@example.com"),
    engineer: await createUser("IT Support Engineer", "engineer@example.com"),
    anotherEngineer: await createUser("IT Support Engineer", "engineer2@example.com"),
  };
});

async function createUser(role, email) {
  return User.create({ name: role, email, passwordHash: "StrongPassword123!", role });
}

function createApi() {
  const app = express();
  app.use(express.json());
  app.use("/api/incidents", createIncidentRouter());
  app.use("/api/dashboard", createDashboardRouter());
  app.use(notFound);
  app.use(errorHandler);
  const server = app.listen(0);
  return new Promise((resolve) => {
    server.once("listening", () => {
      const { port } = server.address();
      resolve({
        request: (path, user, options = {}) => fetch(`http://127.0.0.1:${port}${path}`, {
          ...options,
          headers: {
            ...(options.body ? { "content-type": "application/json" } : {}),
            ...(user ? { authorization: `Bearer ${jwt.sign({ sub: user.id }, process.env.JWT_SECRET)}` } : {}),
            ...options.headers,
          },
        }),
        close: () => new Promise((done, reject) => {
          server.close((error) => error ? reject(error) : done());
        }),
      });
    });
  });
}

async function withApi(callback) {
  const api = await createApi();
  try {
    await callback(api);
  } finally {
    await api.close();
  }
}

const incidentPayload = (overrides = {}) => ({
  title: "Network access unavailable",
  description: "Users cannot reach the internal network.",
  category: "Network",
  impact: "High",
  urgency: "High",
  ...overrides,
});

async function createIncident(request, user, payload = incidentPayload()) {
  const response = await request("/api/incidents", user, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const body = await response.json();
  assert.equal(response.status, 201, JSON.stringify(body));
  return body.data.incident;
}

test("creates incidents with a unique ID, derived priority and server-owned fields", async () => {
  await withApi(async ({ request }) => {
    const invalid = await request("/api/incidents", users.reporter, {
      method: "POST",
      body: JSON.stringify(incidentPayload({
        priority: "P4",
        status: "Resolved",
        reporter: users.admin.id,
      })),
    });
    assert.equal(invalid.status, 400);

    const first = await createIncident(request, users.reporter);
    const second = await createIncident(request, users.reporter, incidentPayload({ title: "Second incident" }));
    assert.match(first.incidentId, /^INC-\d{4}-\d{6}$/);
    assert.notEqual(first.incidentId, second.incidentId);
    assert.equal(first.priority, "P1");
    assert.equal(first.status, "Open");
    assert.equal(first.reporter.toString(), users.reporter.id);
    assert.equal(first.activity[0].type, "created");
    assert.equal(new Date(first.slaDeadline).getTime() - Date.now() <= 4 * 60 * 60 * 1000, true);
  });
});

test("enforces ownership and roles through listing, assignment, status, comments, and deletion", async () => {
  await withApi(async ({ request }) => {
    const incident = await createIncident(request, users.reporter);
    assert.equal((await request(`/api/incidents/${incident._id}`, users.anotherReporter)).status, 404);
    assert.equal((await request("/api/incidents", users.anotherReporter)).status, 200);
    assert.equal((await request(`/api/incidents/${incident._id}/status`, users.reporter, {
      method: "PATCH",
      body: JSON.stringify({ status: "Resolved", resolutionNotes: "Fixed" }),
    })).status, 403);
    assert.equal((await request(`/api/incidents/${incident._id}/comments`, users.anotherReporter, {
      method: "POST",
      body: JSON.stringify({ body: "Unauthorized comment" }),
    })).status, 404);

    const badAssignment = await request(`/api/incidents/${incident._id}/assign`, users.admin, {
      method: "PATCH",
      body: JSON.stringify({ assignedEngineer: users.reporter.id }),
    });
    assert.equal(badAssignment.status, 400);
    const assignment = await request(`/api/incidents/${incident._id}/assign`, users.admin, {
      method: "PATCH",
      body: JSON.stringify({ assignedEngineer: users.engineer.id }),
    });
    assert.equal(assignment.status, 200);
    const visible = await request(`/api/incidents/${incident._id}`, users.engineer);
    assert.equal(visible.status, 200);
    assert.equal((await request(`/api/incidents/${incident._id}`, users.anotherEngineer)).status, 404);

    assert.equal((await request(`/api/incidents/${incident._id}/status`, users.engineer, {
      method: "PATCH",
      body: JSON.stringify({ status: "In Progress" }),
    })).status, 200);
    assert.equal((await request(`/api/incidents/${incident._id}/status`, users.engineer, {
      method: "PATCH",
      body: JSON.stringify({ status: "Resolved" }),
    })).status, 400);
    const resolved = await request(`/api/incidents/${incident._id}/status`, users.engineer, {
      method: "PATCH",
      body: JSON.stringify({ status: "Resolved", resolutionNotes: "Connectivity restored" }),
    });
    const resolvedBody = await resolved.json();
    assert.equal(resolved.status, 200);
    assert.ok(resolvedBody.data.incident.resolvedAt);

    const comment = await request(`/api/incidents/${incident._id}/comments`, users.reporter, {
      method: "POST",
      body: JSON.stringify({ body: "Thanks for the update." }),
    });
    assert.equal(comment.status, 201);
    const saved = await Incident.findById(incident._id);
    assert.equal(saved.comments.length, 1);
    assert.ok(saved.activity.some((entry) => entry.type === "assigned"));
    assert.ok(saved.activity.some((entry) => entry.type === "status_changed"));
    assert.ok(saved.activity.some((entry) => entry.type === "resolved"));
    assert.ok(saved.activity.some((entry) => entry.type === "commented"));

    assert.equal((await request(`/api/incidents/${incident._id}`, users.reporter, {
      method: "PATCH",
      body: JSON.stringify({ reporter: users.admin.id, status: "Resolved" }),
    })).status, 403);
    assert.equal((await request(`/api/incidents/not-an-id`, users.admin)).status, 400);
    assert.equal((await request(`/api/incidents/${incident._id}`, users.reporter, {
      method: "DELETE",
    })).status, 403);
    assert.equal((await request(`/api/incidents/${incident._id}`, users.admin, {
      method: "PATCH",
      body: JSON.stringify({ title: "Updated title" }),
    })).status, 200);
  });
});

test("supports validated search, filtering, sorting and pagination and admin deletion", async () => {
  await withApi(async ({ request }) => {
    await createIncident(request, users.reporter);
    await createIncident(request, users.anotherReporter, incidentPayload({
      title: "Printer offline",
      category: "Hardware",
      impact: "Low",
      urgency: "Low",
    }));

    const reporterList = await request("/api/incidents?search=Network&category=Network&sort=createdAt&order=asc&limit=1&page=1", users.reporter);
    const body = await reporterList.json();
    assert.equal(reporterList.status, 200);
    assert.equal(body.data.pagination.total, 1);
    assert.equal(body.data.pagination.limit, 1);
    assert.equal(body.data.incidents[0].title, "Network access unavailable");
    assert.equal((await request("/api/incidents?limit=101", users.admin)).status, 400);
    assert.equal((await request("/api/incidents?sort=__proto__", users.admin)).status, 400);

    const all = await Incident.find().sort({ _id: 1 });
    assert.equal((await request(`/api/incidents/${all[0]._id}`, users.admin, { method: "DELETE" })).status, 200);
    assert.equal((await request(`/api/incidents/${all[0]._id}`, users.admin)).status, 404);
  });
});

test("admin impact changes recalculate priority and SLA deadline with recorded activity", async () => {
  await withApi(async ({ request }) => {
    const incident = await createIncident(request, users.reporter);
    const initialDeadline = new Date(incident.slaDeadline).getTime();
    const response = await request(`/api/incidents/${incident._id}`, users.admin, {
      method: "PATCH",
      body: JSON.stringify({ impact: "Low", urgency: "High" }),
    });
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.data.incident.priority, "P3");
    const changedAt = Date.now();
    const updatedDeadline = new Date(body.data.incident.slaDeadline).getTime();
    assert.ok(updatedDeadline > initialDeadline);
    assert.ok(Math.abs(updatedDeadline - (changedAt + 24 * 60 * 60 * 1000)) < 1000);
    assert.ok(body.data.incident.activity.some((entry) => entry.type === "priority_changed"));

    await request(`/api/incidents/${incident._id}/status`, users.admin, {
      method: "PATCH",
      body: JSON.stringify({ status: "Resolved", resolutionNotes: "Resolved for SLA test" }),
    });
    const resolved = await Incident.findById(incident._id);
    const frozenDeadline = resolved.slaDeadline.getTime();
    await request(`/api/incidents/${incident._id}`, users.admin, {
      method: "PATCH",
      body: JSON.stringify({ impact: "High", urgency: "High" }),
    });
    const adjustedResolved = await Incident.findById(incident._id);
    assert.equal(adjustedResolved.priority, "P1");
    assert.equal(adjustedResolved.slaDeadline.getTime(), frozenDeadline);
    await request(`/api/incidents/${incident._id}/status`, users.admin, {
      method: "PATCH",
      body: JSON.stringify({ status: "Open" }),
    });
    const reopened = await Incident.findById(incident._id);
    assert.equal(reopened.resolvedAt, null);
    assert.ok(Math.abs(reopened.slaDeadline.getTime() - (Date.now() + 4 * 60 * 60 * 1000)) < 1000);
  });
});

test("dashboard aggregates real incidents and scopes every statistic by role", async () => {
  await withApi(async ({ request }) => {
    const own = await createIncident(request, users.reporter);
    const other = await createIncident(request, users.anotherReporter, incidentPayload({
      title: "Database unavailable",
      category: "Database",
    }));

    await Incident.updateOne({ _id: own._id }, { $set: { slaDeadline: new Date(Date.now() - 1000) } });
    await request(`/api/incidents/${other._id}/assign`, users.admin, {
      method: "PATCH",
      body: JSON.stringify({ assignedEngineer: users.engineer.id }),
    });
    await request(`/api/incidents/${other._id}/status`, users.engineer, {
      method: "PATCH",
      body: JSON.stringify({ status: "Resolved", resolutionNotes: "Database restored" }),
    });

    const adminResponse = await request("/api/dashboard/summary", users.admin);
    const admin = await adminResponse.json();
    assert.equal(adminResponse.status, 200);
    assert.equal(admin.data.totalIncidents, 2);
    assert.equal(admin.data.openIncidents, 1);
    assert.equal(admin.data.activeIncidents, 1);
    assert.equal(admin.data.resolvedIncidents, 1);
    assert.equal(admin.data.criticalIncidents, 2);
    assert.equal(admin.data.slaBreaches, 1);
    assert.equal(admin.data.slaComplianceDenominator, 2);
    assert.equal(admin.data.slaComplianceNumerator, 1);
    assert.equal(admin.data.slaComplianceRate, 50);
    assert.ok(admin.data.averageResolutionTimeMs >= 0);
    assert.equal(admin.data.mttrSampleSize, 1);
    assert.equal(admin.data.engineerWorkload.activeIncidentTotal, 1);
    assert.ok(Array.isArray(admin.data.trend));
    assert.equal(admin.data.categoryDistribution.reduce((sum, item) => sum + item.count, 0), 2);
    assert.equal(admin.data.priorityDistribution.find((item) => item.priority === "P1").count, 2);
    assert.ok(admin.data.statusDistribution.some((item) => item.status === "Resolved" && item.count === 1));
    assert.ok(admin.data.recentActivity.some((activity) => activity.type === "resolved"));

    const reporterResponse = await request("/api/dashboard/summary", users.reporter);
    const reporter = await reporterResponse.json();
    assert.equal(reporter.data.totalIncidents, 1);
    assert.equal(reporter.data.slaBreaches, 1);
    assert.equal(reporter.data.engineerWorkload, null);
    const engineerResponse = await request("/api/dashboard/summary", users.engineer);
    const engineer = await engineerResponse.json();
    assert.equal(engineer.data.totalIncidents, 1);
    assert.equal(engineer.data.resolvedIncidents, 1);
    assert.equal((await request("/api/dashboard/summary")).status, 401);
    const today = new Date().toISOString().slice(0, 10);
    const ranged = await request(`/api/dashboard/summary?from=${today}&to=${today}`, users.reporter);
    assert.equal((await ranged.json()).data.totalIncidents, 1);
    assert.equal((await request("/api/dashboard/summary?from=invalid", users.admin)).status, 400);
  });
});
