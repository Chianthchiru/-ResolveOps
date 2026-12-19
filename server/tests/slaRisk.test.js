const assert = require("node:assert/strict");
const { after, before, beforeEach, test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const Incident = require("../models/Incident");
const User = require("../models/User");
const createSlaRouter = require("../routes/slaRoutes");
const notFound = require("../middleware/notFound");
const errorHandler = require("../middleware/errorHandler");
const { classifySlaRisk } = require("../services/slaRisk");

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
  };
});

async function createUser(role, email) {
  return User.create({ name: role, email, passwordHash: "StrongPassword123!", role });
}

function createApi() {
  const serverApp = express();
  serverApp.use("/api/sla", createSlaRouter());
  serverApp.use(notFound);
  serverApp.use(errorHandler);
  const server = serverApp.listen(0);
  return new Promise((resolve) => {
    server.once("listening", () => {
      const { port } = server.address();
      resolve({
        request: (path, user) => fetch(`http://127.0.0.1:${port}${path}`, {
          headers: user ? { authorization: `Bearer ${jwt.sign({ sub: user.id }, process.env.JWT_SECRET)}` } : {},
        }),
        close: () => new Promise((done, reject) => server.close((error) => error ? reject(error) : done())),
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

async function createIncident(reporter, overrides = {}) {
  const incident = new Incident({
    title: "Service issue",
    description: "A service is unavailable.",
    category: "Software",
    impact: "Medium",
    urgency: "Medium",
    reporter: reporter._id,
    ...overrides,
  });
  await incident.save();
  return incident;
}

test("classifies SLA risk using deadline, duration consumed, priority, assignment and status", () => {
  const now = new Date("2026-01-01T00:00:00Z");
  const onTrack = classifySlaRisk({
    priority: "P4",
    status: "In Progress",
    assignedEngineer: "engineer-id",
    slaDeadline: new Date(now.getTime() + 48 * 60 * 60 * 1000),
  }, now);
  assert.equal(onTrack.level, "On Track");
  assert.equal(onTrack.score, 0);

  const attention = classifySlaRisk({
    priority: "P4",
    status: "In Progress",
    assignedEngineer: "engineer-id",
    slaDeadline: new Date(now.getTime() + 18 * 60 * 60 * 1000),
  }, now);
  assert.equal(attention.level, "Attention Required");
  assert.equal(attention.consumedPercent, 63);

  const high = classifySlaRisk({
    priority: "P1",
    status: "Open",
    assignedEngineer: null,
    slaDeadline: new Date(now.getTime() + 60 * 60 * 1000),
  }, now);
  assert.equal(high.level, "High Risk");
  assert.ok(high.reasons.some((reason) => reason.includes("unassigned")));
  assert.ok(high.action.includes("Assign"));

  const breached = classifySlaRisk({
    priority: "P2",
    status: "Open",
    assignedEngineer: null,
    slaDeadline: now,
  }, now);
  assert.equal(breached.level, "Breached");
  assert.ok(breached.action.includes("immediately"));

  const resolved = classifySlaRisk({
    priority: "P1",
    status: "Resolved",
    assignedEngineer: null,
    slaDeadline: now,
  }, now);
  assert.equal(resolved.level, "Excluded");
});

test("SLA risk endpoint is authenticated, excludes resolved records, and respects incident visibility", async () => {
  const own = await createIncident(users.reporter, { slaDeadline: new Date(Date.now() + 20 * 60 * 60 * 1000) });
  await createIncident(users.anotherReporter, {
    assignedEngineer: users.engineer._id,
    slaDeadline: new Date(Date.now() + 20 * 60 * 60 * 1000),
  });
  await createIncident(users.reporter, { status: "Resolved" });

  await withApi(async ({ request }) => {
    assert.equal((await request("/api/sla/risks", null)).status, 401);
    const reporterResponse = await request("/api/sla/risks", users.reporter);
    const reporterData = (await reporterResponse.json()).data;
    assert.equal(reporterResponse.status, 200);
    assert.deepEqual(reporterData.incidents.map((incident) => incident._id), [own.id]);
    assert.match(reporterData.calculation, /Deterministic risk points/);
    const engineerResponse = await request("/api/sla/risks", users.engineer);
    assert.equal((await engineerResponse.json()).data.incidents.length, 1);
    const adminResponse = await request("/api/sla/risks", users.admin);
    assert.equal((await adminResponse.json()).data.pagination.total, 2);
    assert.equal((await request("/api/sla/risks?limit=201", users.admin)).status, 400);
  });
});
